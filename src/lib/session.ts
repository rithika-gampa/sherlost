import "server-only";
import { cookies } from "next/headers";
import { db } from "./supabase";
import type { Profile } from "./types";

/** Demo sign-in: user picked in the header switcher, kept in a cookie. Swap for Supabase Auth later. */
export { DEMO_USERS, ALL_USERS, userName } from "./users";
import { DEMO_USERS } from "./users";

/*
 * SESSION CONTRACT (stable: other modules depend on these signatures; the auth agent owns the bodies)
 *
 *   currentUser():  the signed-in attendee account for the current space, or null
 *   requireUser():  same, but redirects to sign-in when there is none (never returns null)
 *   currentAdmin(): the signed-in admin account, or null
 *   requireAdmin(): same, but redirects to /auth/admin when there is none
 *
 * All four must be wrapped in React cache() so a page + layout + header share one lookup per request.
 * The bodies below are TEMPORARY demo stubs (cookie lf_user) until device/password auth lands.
 */
import { cache } from "react";
import { redirect } from "next/navigation";

const demoUser = cache(async (): Promise<Profile> => {
  const id = (await cookies()).get("lf_user")?.value;
  return DEMO_USERS.find((u) => u.id === id) ?? DEMO_USERS[0];
});

export const currentUser = cache(async (): Promise<Profile | null> => {
  const u = await demoUser();
  return u.role === "admin" ? null : u;
});

export const requireUser = cache(async (): Promise<Profile> => {
  return (await currentUser()) ?? redirect("/");
});

export const currentAdmin = cache(async (): Promise<Profile | null> => {
  const u = await demoUser();
  return u.role === "admin" ? u : null;
});

export const requireAdmin = cache(async (): Promise<Profile> => {
  return (await currentAdmin()) ?? redirect("/auth/admin");
});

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
