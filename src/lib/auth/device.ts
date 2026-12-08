import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { db } from "../supabase";
import type { Profile } from "../types";

/**
 * Device sign-in. A device is a random 32-byte token in the long-lived httpOnly cookie `lf_device`.
 * We store only sha256(token) in device_sessions(token_hash, profile_id), so a database leak doesn't
 * leak sign-ins. One device can hold several accounts: one attendee account per space, plus an admin.
 *
 * Reading is safe anywhere on the server. Writing (attach / detach / cookies) only works in
 * server actions and route handlers, because server components can't set cookies.
 */

export const DEVICE_COOKIE = "lf_device";
export const SPACE_COOKIE = "lf_space";
const YEAR = 60 * 60 * 24 * 365;
const TOUCH_EVERY_MS = 60 * 60 * 1000;

export const cookieOptions = {
  path: "/",
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: YEAR,
};

export type DeviceAccount = Profile & { last_seen_at: string };

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Hash of this device's token, or null when the device has never signed in. */
const deviceHash = cache(async (): Promise<string | null> => {
  const token = (await cookies()).get(DEVICE_COOKIE)?.value;
  return token && token.length >= 32 ? hashToken(token) : null;
});

/** Strip server-only columns (password_hash) so a Profile can be passed to client components. */
export function publicProfile(p: object): Profile {
  const r = p as Record<string, unknown>;
  return {
    id: r.id as string,
    name: r.name as string,
    role: r.role as Profile["role"],
    department: (r.department as string | null) ?? null,
    space_id: (r.space_id as string | null) ?? null,
    email: (r.email as string | null) ?? null,
  };
}

/** All accounts signed in on this device, most recently used first. One query per request. */
export const deviceAccounts = cache(async (): Promise<DeviceAccount[]> => {
  const hash = await deviceHash();
  if (!hash) return [];
  const { data } = await db
    .from("device_sessions")
    .select("profile_id, last_seen_at, profile:profiles!device_sessions_profile_id_fkey(*)")
    .eq("token_hash", hash);
  return ((data ?? []) as unknown as { last_seen_at: string; profile: Record<string, unknown> | null }[])
    .filter((r) => r.profile)
    .map((r) => ({ ...publicProfile(r.profile!), last_seen_at: r.last_seen_at }))
    .sort((a, b) => (a.last_seen_at < b.last_seen_at ? 1 : -1));
});

/** Bump last_seen_at for the account in use, at most once an hour (no write on every request) unless forced. */
export async function touch(account: DeviceAccount, force = false) {
  if (!force && Date.now() - +new Date(account.last_seen_at) < TOUCH_EVERY_MS) return;
  const hash = await deviceHash();
  if (!hash) return;
  await db.from("device_sessions").update({ last_seen_at: new Date().toISOString() }).eq("token_hash", hash).eq("profile_id", account.id);
}

/** This device's token, creating and storing one if needed. Actions / route handlers only. */
async function ensureToken(): Promise<string> {
  const jar = await cookies();
  let token = jar.get(DEVICE_COOKIE)?.value;
  if (!token || token.length < 32) token = randomBytes(32).toString("base64url");
  jar.set(DEVICE_COOKIE, token, cookieOptions); // re-set to roll the 1-year expiry
  return token;
}

/**
 * Sign this device in to an account. An attendee account replaces any other account this device
 * holds in the same space; an admin account replaces any other admin account. Actions / route handlers only.
 */
export async function attachAccount(profile: Profile) {
  const hash = hashToken(await ensureToken());
  const now = new Date().toISOString();

  const others = (await deviceAccounts()).filter(
    (a) => a.id !== profile.id && (profile.role === "admin" ? a.role === "admin" : a.role !== "admin" && a.space_id === profile.space_id),
  );
  if (others.length) await db.from("device_sessions").delete().eq("token_hash", hash).in("profile_id", others.map((a) => a.id));

  await db
    .from("device_sessions")
    .upsert({ token_hash: hash, profile_id: profile.id, last_seen_at: now }, { onConflict: "token_hash,profile_id" });
}

/** Sign this device out of one account. Actions / route handlers only. */
export async function detachAccount(profileId: string) {
  const hash = await deviceHash();
  if (!hash) return;
  await db.from("device_sessions").delete().eq("token_hash", hash).eq("profile_id", profileId);
}

/** Make a space the current one (cookie lf_space). Actions / route handlers only. */
export async function setCurrentSpace(spaceId: string | null) {
  const jar = await cookies();
  if (spaceId) jar.set(SPACE_COOKIE, spaceId, cookieOptions);
  else jar.delete(SPACE_COOKIE);
}
