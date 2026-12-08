import "server-only";
import { db } from "./supabase";
import type { Claim, Item, Match, Message } from "./types";

/** Everything the claim page needs, for either party. */
export type ClaimView = Claim & {
  found: Item;
  lost: Item | null;
  match: Match | null;
  claimantName: string;
  finderName: string;
};
export type ClaimRole = "claimant" | "finder";

/** Claim statuses in which the claim is still going somewhere. */
export const ACTIVE: Claim["status"][] = ["awaiting_location", "awaiting_answers", "finder_review", "connected"];

export async function profileNames(ids: (string | null | undefined)[]): Promise<Record<string, string>> {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unique.length) return {};
  const { data } = await db.from("profiles").select("id, name").in("id", unique);
  return Object.fromEntries((data ?? []).map((p) => [p.id as string, p.name as string]));
}

export async function getClaimRow(id: string) {
  const { data } = await db.from("claims").select("*").eq("id", id).maybeSingle();
  return data as Claim | null;
}

export async function getClaimView(id: string): Promise<ClaimView | null> {
  const claim = await getClaimRow(id);
  if (!claim) return null;
  const [{ data: found }, { data: match }] = await Promise.all([
    db.from("items").select("*").eq("id", claim.found_id).maybeSingle(),
    claim.match_id ? db.from("matches").select("*").eq("id", claim.match_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!found) return null;
  const { data: lost } = match ? await db.from("items").select("*").eq("id", match.lost_id).maybeSingle() : { data: null };
  const names = await profileNames([claim.claimant_id, found.reporter_id]);
  return {
    ...claim,
    found: found as Item,
    lost: (lost as Item) ?? null,
    match: (match as Match) ?? null,
    claimantName: names[claim.claimant_id] ?? "The owner",
    finderName: names[found.reporter_id] ?? "The finder",
  };
}

export function roleIn(c: { claimant_id: string; found: Pick<Item, "reporter_id"> }, userId: string): ClaimRole | null {
  if (c.claimant_id === userId) return "claimant";
  if (c.found.reporter_id === userId) return "finder";
  return null;
}

/** A claimant's claims on one match, newest first. */
export async function claimsOnMatch(matchId: string, claimantId: string) {
  const { data } = await db.from("claims").select("*").eq("match_id", matchId).eq("claimant_id", claimantId).order("created_at", { ascending: false });
  return (data ?? []) as Claim[];
}

/** Why a claim ended up rejected, for the copy on the claim page. */
export function rejectReason(c: Pick<Claim, "status" | "location_ok" | "finder_decision" | "evaluation">): "location" | "answers" | "declined" | "taken" | null {
  if (c.status !== "rejected") return null;
  if (c.location_ok === false) return "location";
  if (c.finder_decision === "declined") return "declined";
  if (c.evaluation) return "answers";
  return "taken";
}

/**
 * One retry is allowed, and only after a failed location step:
 * a new claim may start if the only earlier claim on this match failed on location.
 */
export function canRetry(claims: Pick<Claim, "status" | "location_ok">[]): boolean {
  return claims.length === 1 && claims[0].status === "rejected" && claims[0].location_ok === false;
}

export async function getMessages(claimId: string, since?: string) {
  const q = db.from("messages").select("*").eq("claim_id", claimId).order("created_at", { ascending: true }).limit(500);
  const { data } = await q;
  let rows = (data ?? []) as Message[];
  if (since) rows = rows.filter((m) => m.created_at > since);
  return rows;
}
