import "server-only";
import { db } from "./supabase";
import type { AgentEvent, Claim, Item, Match } from "./types";

export type MatchWithItems = Match & { lost: Item; found: Item };
const MATCH_SELECT = "*, lost:items!matches_lost_id_fkey(*), found:items!matches_found_id_fkey(*)";

export async function getItem(id: string) {
  const { data } = await db.from("items").select("*").eq("id", id).maybeSingle();
  return data as Item | null;
}

export async function matchesFor(item: Item) {
  const col = item.kind === "lost" ? "lost_id" : "found_id";
  const { data } = await db.from("matches").select(MATCH_SELECT).eq(col, item.id).order("score", { ascending: false });
  return (data ?? []) as MatchWithItems[];
}

export async function getMatch(id: string) {
  const { data } = await db.from("matches").select(MATCH_SELECT).eq("id", id).maybeSingle();
  return data as MatchWithItems | null;
}

export async function eventsFor(filter: { item_id?: string[]; claim_id?: string; match_id?: string }, limit = 30) {
  let q = db.from("agent_events").select("*").order("created_at", { ascending: true }).limit(limit);
  if (filter.item_id) q = q.in("item_id", filter.item_id);
  if (filter.claim_id) q = q.eq("claim_id", filter.claim_id);
  if (filter.match_id) q = q.eq("match_id", filter.match_id);
  const { data } = await q;
  return (data ?? []) as AgentEvent[];
}

export async function claimsBy(userId: string) {
  const { data } = await db.from("claims").select("*, found:items!claims_found_id_fkey(*)").eq("claimant_id", userId).order("created_at", { ascending: false });
  return (data ?? []) as (Claim & { found: Item })[];
}

export async function getClaim(id: string) {
  const { data } = await db.from("claims").select("*, found:items!claims_found_id_fkey(*)").eq("id", id).maybeSingle();
  return data as (Claim & { found: Item }) | null;
}
