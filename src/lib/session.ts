import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./supabase";
import { deviceAccounts, touch, SPACE_COOKIE } from "./auth/device";
import type { Profile } from "./types";

/** @deprecated Legacy demo users, kept only for older imports and the seed. Real accounts live in `profiles`. */
export { DEMO_USERS, ALL_USERS, userName } from "./users";

/*
 * SESSION CONTRACT (stable: other modules depend on these signatures)
 *
 *   currentUser():    the attendee account for the current space, or null
 *   requireUser():    same, but redirects to "/" when there is none
 *   currentAdmin():   the admin account signed in on this device, or null
 *   requireAdmin():   same, but redirects to /auth/admin when there is none
 *   currentAccount(): admin ?? attendee (shared chrome like the header)
 *
 * Accounts come from this device's sign-ins (cookie lf_device, see lib/auth/device.ts).
 * The current attendee is the device's attendee account whose space_id equals cookie lf_space;
 * with no (or a stale) lf_space, the most recently used attendee account.
 * All are React cache()d: a page, its layout and the header share one lookup per request.
 */

export const currentUser = cache(async (): Promise<Profile | null> => {
  const [accounts, jar] = await Promise.all([deviceAccounts(), cookies()]);
  const attendees = accounts.filter((a) => a.role !== "admin");
  if (!attendees.length) return null;
  const spaceId = jar.get(SPACE_COOKIE)?.value;
  const pick = attendees.find((a) => a.space_id === spaceId) ?? attendees[0];
  await touch(pick);
  const { last_seen_at: _, ...profile } = pick;
  return profile;
});

export const requireUser = cache(async (): Promise<Profile> => (await currentUser()) ?? redirect("/"));

export const currentAdmin = cache(async (): Promise<Profile | null> => {
  const pick = (await deviceAccounts()).find((a) => a.role === "admin");
  if (!pick) return null;
  await touch(pick);
  const { last_seen_at: _, ...profile } = pick;
  return profile;
});

export const requireAdmin = cache(async (): Promise<Profile> => (await currentAdmin()) ?? redirect("/auth/admin"));

/** Either kind of account (for shared chrome like the header). */
export const currentAccount = cache(async (): Promise<Profile | null> => (await currentAdmin()) ?? (await currentUser()));

export async function notify(userId: string, title: string, body: string, link?: string) {
  await db.from("notifications").insert({ user_id: userId, title, body, link });
}

export async function logEvent(e: {
  agent: "intake" | "matching" | "verification" | "system" | "admin";
  message: string;
  item_id?: string;
  match_id?: string;
  claim_id?: string;
  data?: unknown;
}) {
  await db.from("agent_events").insert(e);
}
