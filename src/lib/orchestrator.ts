import "server-only";
import { after } from "next/server";
import { db } from "./supabase";
import { logEvent, notify } from "./session";
import { runMatching } from "./agents/matching";
import { answersPass, checkLocation, evaluateAnswers, generateQuestions, MAX_PLACES } from "./agents/verification";
import { ACTIVE, canRetry, claimsOnMatch, getClaimRow } from "./claims";
import { CAMPUS } from "./campus";
import { CAMPUS_SPACE, SENSITIVE_CATEGORIES, type Claim, type Item, type ItemProfile, type Kind, type LocationAnswer, type Match } from "./types";

/**
 * The coordinated workflow. Every decision is written to agent_events (the audit log).
 *
 *   report ─► Intake Agent ─► (after response) Matching Agent ─► owner notified, no location
 *   owner  ─► "Is this yours?" ─► where did you lose it? (or "not sure" + last seen)
 *          ─► hidden-detail questions ─► finder reviews ─► accepted ─► private chat ─► returned
 * No administrator is in the loop.
 */

const pct = (n: number) => `${Math.round(n * 100)}`;
const now = () => new Date().toISOString();
const claimLink = (id: string) => `/claims/${id}`;

/** Run work after the response is sent; falls back to fire-and-forget outside a request (scripts). */
function later(task: () => Promise<unknown>) {
  const run = () => task().catch((e) => console.error("[orchestrator] background task failed:", e));
  try {
    after(run);
  } catch {
    void run();
  }
}

// ---------------------------------------------------------------------------
// Reports and matching
// ---------------------------------------------------------------------------

export async function submitReport(input: {
  kind: Kind;
  reporterId: string;
  profile: ItemProfile;
  location: string;
  occurredAt: string;
  custody?: string | null;
  imageUrl?: string | null;
  intakeSource: string;
  spaceId?: string;
}): Promise<string> {
  const p = input.profile;
  const { data: item, error } = await db
    .from("items")
    .insert({
      kind: input.kind,
      reporter_id: input.reporterId,
      title: p.title,
      description: p.description,
      category: p.category,
      color: p.color,
      brand: p.brand,
      material: p.material,
      public_features: p.public_features,
      private_features: p.private_features,
      location: input.location,
      occurred_at: input.occurredAt,
      custody: input.custody ?? null,
      image_url: input.imageUrl ?? null,
      sensitive: SENSITIVE_CATEGORIES.includes(p.category),
      missing_info: p.missing_info,
      space_id: input.spaceId ?? CAMPUS_SPACE,
    })
    .select()
    .single();
  if (error || !item) throw new Error(error?.message ?? "Could not save report");

  await logEvent({
    agent: "intake",
    item_id: item.id,
    message: `Profiled ${input.kind} item: ${p.title} (${p.category}). ${p.private_features.length} identifying detail(s) kept hidden.`,
    data: { source: input.intakeSource, private_count: p.private_features.length },
  });

  later(() => matchAndNotify(item as Item));
  return item.id;
}

export async function matchAndNotify(item: Item) {
  const outcomes = await runMatching(item);

  if (!outcomes.length) {
    await logEvent({ agent: "matching", item_id: item.id, message: `No candidates yet. Will re-check automatically when new ${item.kind === "lost" ? "found" : "lost"} items arrive.` });
    if (item.kind === "lost" && item.reporter_id)
      await notify(item.reporter_id, "Report received", `We're watching for "${item.title}". You'll be notified when something similar is turned in.`, `/items/${item.id}`);
    return;
  }

  const live = outcomes.filter((o) => o.state !== "rejected");
  const rejected = outcomes.filter((o) => o.state === "rejected");

  for (const o of outcomes) {
    const { data: m } = await db
      .from("matches")
      .upsert(
        { lost_id: o.lost.id, found_id: o.found.id, score: o.result.score, breakdown: o.result.breakdown, state: o.state, evidence: o.result.evidence },
        { onConflict: "lost_id,found_id" }
      )
      .select()
      .single();
    if (!m) continue;
    // No location in the log: the owner can see their item's activity.
    await logEvent({
      agent: "matching",
      item_id: item.id,
      match_id: m.id,
      message:
        o.state === "rejected"
          ? `Ruled out a look-alike: ${o.result.evidence.conflicting[0] ?? "conflicting evidence"}.`
          : `${o.state === "strong" ? "Strong" : o.state === "possible" ? "Possible" : "Weak"} match (${pct(o.result.score)}): "${o.lost.title}" ↔ "${o.found.title}".${o.usedVision ? " Photos compared." : ""}`,
      data: { score: o.result.score, state: o.state, conflicts: o.result.evidence.conflicting.length },
    });

    if (o.state === "strong" || o.state === "possible") {
      await db.from("items").update({ status: "matched" }).in("id", [o.lost.id, o.found.id]).eq("status", "open");
      if (o.lost.reporter_id)
        await notify(
          o.lost.reporter_id,
          "We found something that matches your description",
          `It might be your ${o.lost.title.toLowerCase()}. Answer a few questions to check.`,
          `/matches/${m.id}`
        );
    }
  }

  await logEvent({
    agent: "matching",
    item_id: item.id,
    message: `Compared against open reports: ${live.length} candidate(s), ${rejected.length} look-alike(s) ruled out.`,
  });

  if (item.kind === "found" && item.reporter_id)
    await notify(
      item.reporter_id,
      "Thanks for turning this in",
      `We're looking for the owner of "${item.title}". ${live.length ? "We may already have found them." : ""}`.trim(),
      `/items/${item.id}`
    );
}

// ---------------------------------------------------------------------------
// Claims: peer-to-peer verification
// ---------------------------------------------------------------------------

/** Error with copy that is safe to show to the user. */
export class FlowError extends Error {}

async function loadClaim(claimId: string) {
  const claim = await getClaimRow(claimId);
  if (!claim) throw new FlowError("Claim not found.");
  const { data: found } = await db.from("items").select("*").eq("id", claim.found_id).single();
  if (!found) throw new FlowError("Item not found.");
  return { claim, found: found as Item };
}

async function updateClaim(id: string, patch: Partial<Claim>) {
  await db.from("claims").update({ ...patch, updated_at: now() }).eq("id", id);
}

/** Questions are generated once per claim, in the background, while the owner answers the location step. */
const QUESTION_POOL = 3;

export async function startClaimFromMatch(matchId: string, claimantId: string): Promise<string> {
  const { data: m } = await db.from("matches").select("*").eq("id", matchId).maybeSingle();
  const match = m as Match | null;
  if (!match) throw new FlowError("This match no longer exists.");
  const { data: lost } = await db.from("items").select("*").eq("id", match.lost_id).single();
  if (!lost || lost.reporter_id !== claimantId) throw new FlowError("Only the person who reported this item lost can claim it.");

  const previous = await claimsOnMatch(matchId, claimantId);
  const open = previous.find((c) => ACTIVE.includes(c.status) || c.status === "returned");
  if (open) return open.id;
  if (previous.length && !canRetry(previous)) return previous[0].id; // the page explains why it's closed

  if (match.state !== "strong" && match.state !== "possible") throw new FlowError("This match isn't close enough to claim.");
  if (match.status === "rejected" || match.status === "recovered") throw new FlowError("This match is closed.");

  const { data: found } = await db.from("items").select("*").eq("id", match.found_id).single();
  if (!found) throw new FlowError("Item not found.");
  if (found.status === "recovered" || found.status === "closed") throw new FlowError("This item has already been returned.");
  if (found.status === "claimed") throw new FlowError("Someone else has already confirmed this item is theirs.");

  const { data: claim, error } = await db
    .from("claims")
    .insert({ found_id: found.id, match_id: matchId, claimant_id: claimantId, status: "awaiting_location", questions: [] })
    .select()
    .single();
  if (error || !claim) throw new Error(error?.message ?? "Could not start claim");

  await db.from("matches").update({ status: "verifying" }).eq("id", matchId);
  await logEvent({
    agent: "verification",
    item_id: found.id,
    match_id: matchId,
    claim_id: claim.id,
    message: previous.length ? "Owner is trying the location step again (last retry)." : "Owner started verifying from a match.",
  });

  // Prepare the questions while the owner picks places. Only kept if they haven't moved on yet.
  later(async () => {
    const questions = await generateQuestions(found as Item, QUESTION_POOL);
    await db.from("claims").update({ questions }).eq("id", claim.id).eq("status", "awaiting_location");
  });
  return claim.id;
}

export async function submitLocation(claimId: string, answer: LocationAnswer) {
  const { claim, found } = await loadClaim(claimId);
  if (claim.status !== "awaiting_location") throw new FlowError("This step is already done.");

  const keys = new Set<string>(CAMPUS.map((l) => l.key));
  const clean: LocationAnswer = answer.unsure
    ? { places: [], unsure: true, last_seen_at: answer.last_seen_at }
    : { places: [...new Set(answer.places)].filter((p) => keys.has(p)).slice(0, MAX_PLACES), unsure: false };
  if (!clean.unsure && !clean.places.length) throw new FlowError("Pick at least one place, or choose “I'm not sure”.");
  if (clean.unsure) {
    const t = new Date(clean.last_seen_at ?? "");
    if (isNaN(+t)) throw new FlowError("Tell us when you last had it.");
    if (+t > Date.now() + 60_000) throw new FlowError("That time is in the future.");
    clean.last_seen_at = t.toISOString();
  }

  const check = checkLocation(clean, found);
  await logEvent({
    agent: "verification",
    item_id: found.id,
    claim_id: claimId,
    message: clean.unsure ? `Owner wasn't sure where they lost it; last-seen time ${check.ok ? "fits" : "doesn't fit"}.` : `Location check ${check.ok ? "passed" : "failed"}.`,
    data: { ok: check.ok, unsure: clean.unsure },
  });

  if (!check.ok) {
    await updateClaim(claimId, { location_answer: clean, location_ok: false, status: "rejected" });
    if (claim.match_id && !canRetry(await claimsOnMatch(claim.match_id, claim.claimant_id))) await closeMatchIfDone(claim);
    return { ok: false as const };
  }

  // Use the questions prepared in the background, or make them now if they aren't ready.
  const need = clean.unsure ? 3 : 2;
  const fresh = await getClaimRow(claimId);
  const pool = fresh?.questions?.length && fresh.questions.length >= need ? fresh.questions : await generateQuestions(found, need);
  await updateClaim(claimId, { location_answer: clean, location_ok: true, questions: pool.slice(0, need), status: "awaiting_answers" });
  return { ok: true as const };
}

export async function submitAnswers(claimId: string, answers: { id: string; answer: string }[]) {
  const { claim, found } = await loadClaim(claimId);
  if (claim.status !== "awaiting_answers") throw new FlowError("These questions were already answered.");
  const clean = claim.questions.map((q) => ({ id: q.id, answer: String(answers.find((a) => a.id === q.id)?.answer ?? "").trim().slice(0, 500) }));
  if (clean.some((a) => !a.answer)) throw new FlowError("Please answer every question.");

  const unsure = !!claim.location_answer?.unsure;
  const evaluation = await evaluateAnswers(claim.questions, clean);
  const pass = answersPass(evaluation, unsure);
  await updateClaim(claimId, { answers: clean, evaluation, status: pass ? "finder_review" : "rejected" });
  await logEvent({
    agent: "verification",
    item_id: found.id,
    claim_id: claimId,
    message: `Graded answers: ${evaluation.summary} ${pass ? "Sent to the finder to confirm." : `Not passed${unsure ? " (stricter check without a location)" : ""}.`}`,
    data: evaluation,
  });

  if (pass && found.reporter_id) await notify(found.reporter_id, "Someone answered your questions: review", `Check their answers for "${found.title}" and accept or decline.`, claimLink(claimId));
  if (!pass) await closeMatchIfDone(claim);
  return { ok: pass };
}

export async function finderDecide(claimId: string, finderId: string, decision: "accepted" | "declined") {
  const { claim, found } = await loadClaim(claimId);
  if (found.reporter_id !== finderId) throw new FlowError("Only the finder can decide.");
  if (claim.status !== "finder_review") throw new FlowError("This claim isn't waiting for you.");

  if (decision === "accepted") {
    await updateClaim(claimId, { finder_decision: "accepted", status: "connected", connected_at: now() });
    await db.from("items").update({ status: "claimed" }).eq("id", found.id);
    if (claim.match_id) {
      const { data: m } = await db.from("matches").update({ status: "approved" }).eq("id", claim.match_id).select("lost_id").single();
      if (m) await db.from("items").update({ status: "claimed" }).eq("id", m.lost_id);
    }
    // Anyone else still trying to claim the same item is told kindly.
    const { data: others } = await db.from("claims").select("id, claimant_id, status").eq("found_id", found.id).neq("id", claimId);
    for (const o of (others ?? []).filter((o) => ACTIVE.includes(o.status))) {
      await updateClaim(o.id, { status: "rejected" });
      await notify(o.claimant_id, "This item went to its owner", "Another person confirmed it was theirs. We'll keep watching for yours.", claimLink(o.id));
    }
    await notify(claim.claimant_id, "The finder accepted: chat to arrange pickup", `Open the chat to agree where and when to meet.`, claimLink(claimId));
  } else {
    await updateClaim(claimId, { finder_decision: "declined", status: "rejected" });
    await notify(claim.claimant_id, "The finder couldn't confirm it", "They didn't recognise the details as matching. We'll keep watching for your item.", claimLink(claimId));
    await closeMatchIfDone(claim);
  }
  await logEvent({ agent: "verification", item_id: found.id, claim_id: claimId, message: `Finder ${decision} the claim.` });
}

export async function markReturned(claimId: string, byUserId: string) {
  const { claim, found } = await loadClaim(claimId);
  const role = byUserId === claim.claimant_id ? "claimant" : byUserId === found.reporter_id ? "finder" : null;
  if (!role) throw new FlowError("Not your claim.");
  if (claim.status !== "connected") throw new FlowError("Only connected claims can be marked returned.");

  await updateClaim(claimId, { status: "returned", returned_at: now() });
  await db.from("items").update({ status: "recovered" }).eq("id", found.id);
  if (claim.match_id) {
    const { data: m } = await db.from("matches").update({ status: "recovered" }).eq("id", claim.match_id).select("lost_id").single();
    if (m) await db.from("items").update({ status: "recovered" }).eq("id", m.lost_id);
  }
  const other = role === "claimant" ? found.reporter_id : claim.claimant_id;
  if (other)
    await notify(other, "Marked as returned", role === "claimant" ? "The owner says they have it back. Thank you!" : "The finder marked it as returned. Glad you got it back!", claimLink(claimId));
  await logEvent({ agent: "verification", item_id: found.id, claim_id: claimId, message: `Marked returned by the ${role === "claimant" ? "owner" : "finder"}.` });
}

/** Hide the match from the owner once no more attempts are possible. */
async function closeMatchIfDone(claim: Claim) {
  if (!claim.match_id) return;
  const all = await claimsOnMatch(claim.match_id, claim.claimant_id);
  if (!all.some((c) => ACTIVE.includes(c.status))) await db.from("matches").update({ status: "rejected" }).eq("id", claim.match_id);
}
