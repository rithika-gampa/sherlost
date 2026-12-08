import "server-only";
import { db } from "./supabase";
import { CAMPUS_SPACE, type Space } from "./types";
import { isLive } from "./space-rules";

export { isLive, hasEnded, spaceStatus, eventWhen, CROSS_SPACE_WEIGHT, crossSpaceOk } from "./space-rules";

/**
 * Spaces: a campus (permanent) or an event (temporary, optionally inside one of the admin's campuses).
 * Each space has its own QR code (/join/<code>); attendees get an account in exactly one space.
 * Admins own the spaces they create (spaces.created_by).
 */

export async function getSpace(id: string) {
  const { data } = await db.from("spaces").select("*").eq("id", id).maybeSingle();
  return data as Space | null;
}

export async function spaceByCode(code: string) {
  const { data } = await db.from("spaces").select("*").eq("join_code", code.trim().toUpperCase()).maybeSingle();
  return data as Space | null;
}

export async function allSpaces() {
  const { data } = await db.from("spaces").select("*").order("created_at", { ascending: true });
  return (data ?? []) as Space[];
}

/** Spaces created by this admin, campuses first, then events by start time. */
export async function adminSpaces(adminId: string) {
  const { data } = await db.from("spaces").select("*").eq("created_by", adminId).order("created_at", { ascending: true });
  return ((data ?? []) as Space[]).sort(
    (a, b) => (a.kind === b.kind ? 0 : a.kind === "campus" ? -1 : 1) || (a.starts_at ?? a.created_at).localeCompare(b.starts_at ?? b.created_at),
  );
}

/** The space, if this admin owns it; null otherwise (treat as not found). */
export async function ownedSpace(adminId: string, id: string) {
  const s = await getSpace(id);
  return s && s.created_by === adminId ? s : null;
}

export interface SpaceCounts {
  members: number;
  lost: number;
  found: number;
  returned: number;
}

/** Counts only: no names, titles or anything personal. The local DB has no count(), so count in JS. */
export async function spaceCounts(ids: string[]): Promise<Map<string, SpaceCounts>> {
  const out = new Map(ids.map((id) => [id, { members: 0, lost: 0, found: 0, returned: 0 }]));
  if (!ids.length) return out;
  const [{ data: people }, { data: items }] = await Promise.all([
    db.from("profiles").select("space_id").in("space_id", ids),
    db.from("items").select("space_id, kind, status").in("space_id", ids),
  ]);
  for (const p of people ?? []) out.get(p.space_id)!.members++;
  for (const i of items ?? []) {
    const c = out.get(i.space_id)!;
    if (i.kind === "lost") c.lost++;
    else c.found++;
    // A returned pair marks both items recovered; count each hand-over once, on the found side.
    if (i.kind === "found" && i.status === "recovered") c.returned++;
  }
  return out;
}

/** The attendee's space: their account's space_id, else the campus. */
export async function currentSpace(userId: string): Promise<Space> {
  const { data: p } = await db.from("profiles").select("space_id").eq("id", userId).maybeSingle();
  const [own, campus] = await Promise.all([p?.space_id ? getSpace(p.space_id) : null, getSpace(CAMPUS_SPACE)]);
  return own ?? campus ?? campusFallback();
}

/**
 * @deprecated Accounts belong to one space now. Kept (thin) for the header until it moves to currentSpace().
 * Returns the user's space plus the campus.
 */
export async function mySpaces(userId: string) {
  const own = await currentSpace(userId);
  const list = own.id === CAMPUS_SPACE ? [own] : [(await getSpace(CAMPUS_SPACE)) ?? campusFallback(), own];
  return list.map((s) => ({ ...s, role: (s.created_by === userId ? "organiser" : "member") as "member" | "organiser" }));
}

/** @deprecated Organisers are gone; true only when the user created the space. Kept for old callers. */
export async function isOrganiser(userId: string, spaceId: string) {
  return (await getSpace(spaceId))?.created_by === userId;
}

/** Events running now (or starting within 2 h). */
export async function liveEvents() {
  return (await allSpaces()).filter((s) => s.kind === "event" && isLive(s));
}

/**
 * Which spaces an item is matched against: its own space at full weight, plus the
 * surrounding campus (for an event) or the campus's events (for a campus item) at a lower weight.
 * Sibling events never see each other: that is what keeps matching small as events are added.
 * An event with no parent campus is matched on its own.
 */
export async function matchScope(spaceId: string): Promise<{ ids: string[]; spaces: Map<string, Space> }> {
  const all = await allSpaces();
  const spaces = new Map(all.map((s) => [s.id, s]));
  const me = spaces.get(spaceId);
  if (!me) return { ids: [spaceId], spaces };
  const ids = me.kind === "event" ? (me.parent_id ? [me.id, me.parent_id] : [me.id]) : [me.id, ...all.filter((s) => s.parent_id === me.id).map((s) => s.id)];
  return { ids, spaces };
}

export function makeJoinCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => A[Math.floor(Math.random() * A.length)]).join("");
}

/** A join code no other space uses. */
export async function uniqueJoinCode() {
  for (let i = 0; i < 20; i++) {
    const code = makeJoinCode();
    if (!(await spaceByCode(code))) return code;
  }
  throw new Error("Couldn't generate a unique code. Try again.");
}

function campusFallback(): Space {
  return { id: CAMPUS_SPACE, name: "Campus", kind: "campus", parent_id: null, venue: null, custody: null, starts_at: null, ends_at: null, join_code: null, created_by: null, created_at: new Date(0).toISOString() };
}
