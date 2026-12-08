import "server-only";
import { cache } from "react";
import { db } from "./supabase";
import type { AgentEvent, Claim, Item, Match } from "./types";

/**
 * Shared read queries. Each one is wrapped in React cache(): within one server render, calling it
 * twice with the same arguments (e.g. from generateMetadata, the page and a child component) hits
 * the database once. Outside a render (server actions, after()) cache() is a plain call.
 * Arguments must be primitives for the de-duplication to work, so these take ids, not objects.
 *
 * Full rows ("*") are kept where the return type promises a full Item/Match/Claim: measured against
 * Supabase, a 54 KB result costs the same round trip as a 134 B one (~280 ms from India to the
 * Sydney project); the number of sequential round trips is what matters, not the column list.
 */

export type MatchWithItems = Match & { lost: Item; found: Item };
const MATCH_SELECT = "*, lost:items!matches_lost_id_fkey(*), found:items!matches_found_id_fkey(*)";
const CLAIM_SELECT = "*, found:items!claims_found_id_fkey(*)";

export const getItem = cache(async (id: string) => {
  const { data } = await db.from("items").select("*").eq("id", id).maybeSingle();
  return data as Item | null;
});

const matchesForItem = cache(async (kind: Item["kind"], id: string) => {
  const col = kind === "lost" ? "lost_id" : "found_id";
  const { data } = await db.from("matches").select(MATCH_SELECT).eq(col, id).order("score", { ascending: false });
  return (data ?? []) as MatchWithItems[];
});
export function matchesFor(item: Pick<Item, "id" | "kind">) {
  return matchesForItem(item.kind, item.id);
}

export const getMatch = cache(async (id: string) => {
  const { data } = await db.from("matches").select(MATCH_SELECT).eq("id", id).maybeSingle();
  return data as MatchWithItems | null;
});

const eventsForKey = cache(async (itemIds: string, claimId: string, matchId: string, limit: number) => {
  let q = db.from("agent_events").select("*").order("created_at", { ascending: true }).limit(limit);
  if (itemIds) q = q.in("item_id", itemIds.split(","));
  if (claimId) q = q.eq("claim_id", claimId);
  if (matchId) q = q.eq("match_id", matchId);
  const { data } = await q;
  return (data ?? []) as AgentEvent[];
});
export function eventsFor(filter: { item_id?: string[]; claim_id?: string; match_id?: string }, limit = 30) {
  return eventsForKey(filter.item_id ? filter.item_id.join(",") : "", filter.claim_id ?? "", filter.match_id ?? "", limit);
}

export const claimsBy = cache(async (userId: string) => {
  const { data } = await db.from("claims").select(CLAIM_SELECT).eq("claimant_id", userId).order("created_at", { ascending: false });
  return (data ?? []) as (Claim & { found: Item })[];
});

export const getClaim = cache(async (id: string) => {
  const { data } = await db.from("claims").select(CLAIM_SELECT).eq("id", id).maybeSingle();
  return data as (Claim & { found: Item }) | null;
});

// ---------- small, narrow helpers for the header and dashboards ----------

export type NoteRow = { id: string; title: string; body: string | null; link: string | null; read: boolean; created_at: string };

/** Latest notifications for the bell: only the columns it renders. */
export const notificationsFor = cache(async (userId: string, limit = 12) => {
  const { data } = await db
    .from("notifications")
    .select("id,title,body,link,read,created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as NoteRow[];
});

/**
 * Row count without fetching rows (`count: "exact", head: true`). Filters are equality only,
 * e.g. countRows("items", { space_id: id, kind: "lost" }). Use for admin dashboards.
 */
export function countRows(table: string, eq: Record<string, string | number | boolean> = {}) {
  return countRowsKey(table, JSON.stringify(Object.entries(eq).sort()));
}
const countRowsKey = cache(async (table: string, eqKey: string) => {
  let q = db.from(table).select("*", { count: "exact", head: true });
  for (const [k, v] of JSON.parse(eqKey) as [string, string | number | boolean][]) q = q.eq(k, v);
  const { count } = await q;
  return count ?? 0;
});
