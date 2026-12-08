import "server-only";
import { db } from "./supabase";
import { logEvent, notify } from "./session";
import { runMatching } from "./agents/matching";
import { evaluateAnswers, generateQuestions } from "./agents/verification";
import { locationName } from "./campus";
import { CAMPUS_SPACE, SENSITIVE_CATEGORIES, type Claim, type Item, type ItemProfile, type Kind } from "./types";

/**
 * The coordinated workflow. Each agent receives validated structured data from the
 * previous step and every decision is written to agent_events (the activity feed / audit log).
 *
 *   report ─► Intake Agent ─► Matching Agent ─► notifications
 *   claim  ─► Verification Agent (questions) ─► claimant answers ─► Verification Agent (grade)
 *          ─► administrator decision ─► collection ─► handover recorded ─► recovered
 */

const ADMIN = "u_admin";

/** Who handles an item: the campus office, plus the organisers of the item's event. */
async function staffFor(spaceId: string) {
  if (spaceId === CAMPUS_SPACE) return [ADMIN];
  const { data } = await db.from("space_members").select("user_id").eq("space_id", spaceId).eq("role", "organiser");
  return [ADMIN, ...(data ?? []).map((r) => r.user_id as string)];
}
const staffLink = (userId: string, adminPath: string, spaceId: string) => (userId === ADMIN ? adminPath : `/events/${spaceId}${adminPath.replace(/^\/admin/, "")}`);
const pct = (n: number) => `${Math.round(n * 100)}`;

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

  await matchAndNotify(item as Item);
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
    await logEvent({
      agent: "matching",
      item_id: item.id,
      match_id: m.id,
      message:
        o.state === "rejected"
          ? `Ruled out look-alike "${o.found.title}": ${o.result.evidence.conflicting[0] ?? "conflicting evidence"}.`
          : `${o.state === "strong" ? "Strong" : o.state === "possible" ? "Possible" : "Weak"} match (${pct(o.result.score)}): "${o.lost.title}" ↔ "${o.found.title}" at ${locationName(o.found.location)}.${o.usedVision ? " Photos compared." : ""}`,
      data: { score: o.result.score, state: o.state, conflicts: o.result.evidence.conflicting.length },
    });

    if (o.state === "strong" || o.state === "possible") {
      await db.from("items").update({ status: "matched" }).in("id", [o.lost.id, o.found.id]).eq("status", "open");
      if (o.lost.reporter_id)
        await notify(
          o.lost.reporter_id,
          o.state === "strong" ? "Strong match for your item" : "Possible match for your item",
          `A ${o.found.title.toLowerCase()} was turned in at ${locationName(o.found.location)}. Confirm a few details to claim it.`,
          `/items/${o.lost.id}`
        );
      if (o.state === "strong")
        for (const s of await staffFor(o.found.space_id))
          await notify(s, "New strong match", `${o.lost.title} ↔ ${o.found.title}`, s === ADMIN ? `/admin/matches/${m.id}` : `/events/${o.found.space_id}`);
    }
  }

  await logEvent({
    agent: "matching",
    item_id: item.id,
    message: `Compared against open reports: ${live.length} candidate(s), ${rejected.length} look-alike(s) ruled out.`,
  });

  if (item.kind === "found" && item.reporter_id)
    await notify(item.reporter_id, "Thanks for turning this in", `"${item.title}" is now listed. ${live.length ? "We've already found a possible owner." : ""}`, `/items/${item.id}`);
}

export async function startClaim(foundId: string, claimantId: string): Promise<string> {
  const { data: existing } = await db.from("claims").select("id").eq("found_id", foundId).eq("claimant_id", claimantId).maybeSingle();
  if (existing) return existing.id;

  const { data: found } = await db.from("items").select("*").eq("id", foundId).single();
  if (!found) throw new Error("Item not found");

  // Link to the claimant's own lost report if the Matching Agent already paired them.
  const { data: lostReports } = await db.from("items").select("id").eq("reporter_id", claimantId).eq("kind", "lost");
  const lostIds = (lostReports ?? []).map((l) => l.id);
  const { data: match } = lostIds.length
    ? await db.from("matches").select("*").eq("found_id", foundId).in("lost_id", lostIds).neq("state", "rejected").order("score", { ascending: false }).limit(1).maybeSingle()
    : { data: null };

  const questions = await generateQuestions(found as Item);
  const { data: claim, error } = await db
    .from("claims")
    .insert({ found_id: foundId, match_id: match?.id ?? null, claimant_id: claimantId, questions })
    .select()
    .single();
  if (error || !claim) throw new Error(error?.message ?? "Could not start claim");

  if (match) await db.from("matches").update({ status: "verifying" }).eq("id", match.id);
  await logEvent({
    agent: "verification",
    item_id: foundId,
    claim_id: claim.id,
    message: `Claim opened${match ? " from a matched lost report" : " directly from the listing (no matching lost report)"}. Generated ${questions.length} question(s) from hidden details.`,
  });
  return claim.id;
}

export async function submitAnswers(claimId: string, answers: { id: string; answer: string }[]) {
  const { data: claim } = await db.from("claims").select("*").eq("id", claimId).single();
  if (!claim) throw new Error("Claim not found");
  const c = claim as Claim;
  const evaluation = await evaluateAnswers(c.questions, answers);
  const status = evaluation.recommendation === "reject" ? "escalated" : "review";

  await db.from("claims").update({ answers, evaluation, status, updated_at: new Date().toISOString() }).eq("id", claimId);
  await logEvent({
    agent: "verification",
    item_id: c.found_id,
    claim_id: claimId,
    message: `Graded answers: ${evaluation.summary} Recommendation: ${evaluation.recommendation.toUpperCase()}.${status === "escalated" ? " Escalated to administrator." : ""}`,
    data: evaluation,
  });
  const { data: found } = await db.from("items").select("space_id").eq("id", c.found_id).single();
  const spaceId = (found?.space_id as string) ?? CAMPUS_SPACE;
  for (const s of await staffFor(spaceId))
    await notify(
      s,
      status === "escalated" ? "Claim escalated: answers conflict" : "Claim ready for review",
      evaluation.summary,
      staffLink(s, `/admin/claims/${claimId}`, spaceId)
    );
}

export async function decideClaim(claimId: string, decision: "approve" | "reject", instructions?: string) {
  const { data: claim } = await db.from("claims").select("*, found:items!claims_found_id_fkey(*)").eq("id", claimId).single();
  if (!claim) throw new Error("Claim not found");
  const found = claim.found as Item;
  const ref = `LF-${claimId.slice(0, 4).toUpperCase()}`;

  if (decision === "approve") {
    const text =
      instructions?.trim() ||
      `Collect from ${found.custody ?? "the Lost & Found Office, Admin Block"}, Mon–Sat, 9:00–17:00. Bring your college ID and quote reference ${ref}.`;
    await db.from("claims").update({ status: "approved", collection_instructions: text, updated_at: new Date().toISOString() }).eq("id", claimId);
    await db.from("items").update({ status: "claimed" }).eq("id", found.id);
    if (claim.match_id) await db.from("matches").update({ status: "approved" }).eq("id", claim.match_id);
    // Other open claims on the same item are closed.
    await db.from("claims").update({ status: "rejected" }).eq("found_id", found.id).neq("id", claimId).in("status", ["awaiting_answers", "review", "escalated"]);
    await notify(claim.claimant_id, "Claim approved: ready for pickup", text, `/claims/${claimId}`);
  } else {
    await db.from("claims").update({ status: "rejected", updated_at: new Date().toISOString() }).eq("id", claimId);
    if (claim.match_id) await db.from("matches").update({ status: "rejected" }).eq("id", claim.match_id);
    await notify(claim.claimant_id, "Claim not approved", "The details provided didn't match our records. Visit the Lost & Found Office if you think this is a mistake.", `/claims/${claimId}`);
  }
  await logEvent({ agent: "admin", item_id: found.id, claim_id: claimId, message: `Administrator ${decision === "approve" ? "approved" : "rejected"} claim ${ref}.` });
}

export async function recordHandover(claimId: string, h: { received_by: string; id_checked: boolean; notes?: string }) {
  const { data: claim } = await db.from("claims").select("*").eq("id", claimId).single();
  if (!claim || claim.status !== "approved") throw new Error("Only approved claims can be handed over");
  const handover = { ...h, at: new Date().toISOString() };
  await db.from("claims").update({ status: "recovered", handover, updated_at: handover.at }).eq("id", claimId);
  await db.from("items").update({ status: "recovered" }).eq("id", claim.found_id);
  if (claim.match_id) {
    const { data: m } = await db.from("matches").update({ status: "recovered" }).eq("id", claim.match_id).select("lost_id").single();
    if (m) await db.from("items").update({ status: "recovered" }).eq("id", m.lost_id);
  }
  await notify(claim.claimant_id, "Item recovered", "Handover recorded. Glad you got it back!", `/claims/${claimId}`);
  await logEvent({ agent: "admin", item_id: claim.found_id, claim_id: claimId, message: `Physical handover recorded to ${h.received_by}${h.id_checked ? " (ID checked)" : ""}. Item marked recovered.` });
}

export async function rejectMatch(matchId: string) {
  await db.from("matches").update({ status: "rejected" }).eq("id", matchId);
  await logEvent({ agent: "admin", match_id: matchId, message: "Administrator dismissed this match." });
}
