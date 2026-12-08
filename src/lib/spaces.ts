import "server-only";
import { cookies } from "next/headers";
import { db } from "./supabase";
import { CAMPUS_SPACE, type Space } from "./types";
import { isLive } from "./space-rules";

export { isLive, hasEnded, CROSS_SPACE_WEIGHT, crossSpaceOk } from "./space-rules";

/**
 * Spaces: the campus is permanent; events are temporary spaces inside it.
 * Attendees join an event by scanning its QR code (/join/<code>); their reports then
 * default to that event, and the event's organiser handles them at the event help desk.
 */


export async function getSpace(id: string) {
  const { data } = await db.from("spaces").select("*").eq("id", id).maybeSingle();
  return data as Space | null;
}

export async function spaceByCode(code: string) {
  const { data } = await db.from("spaces").select("*").eq("join_code", code.toUpperCase()).maybeSingle();
  return data as Space | null;
}

export async function allSpaces() {
  const { data } = await db.from("spaces").select("*").order("created_at", { ascending: true });
  return (data ?? []) as Space[];
}

/** Spaces the user belongs to (the campus always included), with their role in each. */
export async function mySpaces(userId: string) {
  const [{ data: rows }, spaces] = await Promise.all([db.from("space_members").select("*").eq("user_id", userId), allSpaces()]);
  const role = new Map((rows ?? []).map((r) => [r.space_id as string, r.role as "member" | "organiser"]));
  return spaces
    .filter((s) => s.kind === "campus" || role.has(s.id))
    .map((s) => ({ ...s, role: role.get(s.id) ?? ("member" as const) }));
}

export async function isOrganiser(userId: string, spaceId: string) {
  const { data } = await db.from("space_members").select("role").eq("space_id", spaceId).eq("user_id", userId).maybeSingle();
  return data?.role === "organiser";
}

/** The space the user is currently looking at (cookie), falling back to the campus. */
export async function currentSpace(userId: string): Promise<Space> {
  const id = (await cookies()).get("lf_space")?.value;
  const mine = await mySpaces(userId);
  return mine.find((s) => s.id === id) ?? mine.find((s) => s.id === CAMPUS_SPACE) ?? campusFallback();
}

/** Events running now (or starting within 2 h): offered on the report form to people who never scanned. */
export async function liveEvents() {
  return (await allSpaces()).filter((s) => s.kind === "event" && isLive(s));
}

/**
 * Which spaces an item is matched against: its own space at full weight, plus the
 * surrounding campus (for an event) or the campus's events (for a campus item) at a lower weight.
 * Sibling events never see each other: that is what keeps matching small as events are added.
 */
export async function matchScope(spaceId: string): Promise<{ ids: string[]; spaces: Map<string, Space> }> {
  const all = await allSpaces();
  const spaces = new Map(all.map((s) => [s.id, s]));
  const me = spaces.get(spaceId);
  if (!me) return { ids: [spaceId], spaces };
  const ids = me.kind === "event" ? [me.id, me.parent_id ?? CAMPUS_SPACE] : [me.id, ...all.filter((s) => s.parent_id === me.id).map((s) => s.id)];
  return { ids, spaces };
}


export function makeJoinCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => A[Math.floor(Math.random() * A.length)]).join("");
}

function campusFallback(): Space {
  return { id: CAMPUS_SPACE, name: "Campus", kind: "campus", parent_id: null, venue: null, custody: null, starts_at: null, ends_at: null, join_code: null, created_by: null, created_at: new Date(0).toISOString() };
}
