import "server-only";
import { cookies } from "next/headers";
import { db } from "./supabase";
import type { Profile } from "./types";

/** Demo sign-in: user picked in the header switcher, kept in a cookie. Swap for Supabase Auth later. */
export { DEMO_USERS, ALL_USERS, userName } from "./users";
import { DEMO_USERS } from "./users";

export async function currentUser(): Promise<Profile> {
  const id = (await cookies()).get("lf_user")?.value;
  return DEMO_USERS.find((u) => u.id === id) ?? DEMO_USERS[0];
}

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
