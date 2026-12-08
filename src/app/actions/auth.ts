"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, usingLocalDb } from "@/lib/supabase";
import { currentAccount, currentAdmin, currentUser } from "@/lib/session";
import { hasEnded, spaceByCode } from "@/lib/spaces";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { attachAccount, detachAccount, deviceAccounts, publicProfile, setCurrentSpace } from "@/lib/auth/device";
import { clearFailures, isLimited, recordFailure } from "@/lib/auth/rate-limit";
import type { Profile } from "@/lib/types";

export type AuthState = { error: string; name?: string; email?: string } | null;

const MIN_PASSWORD = 6;
const TOO_MANY = "Too many tries. Wait a few minutes and try again.";

const cleanName = (v: FormDataEntryValue | null) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
const cleanEmail = (v: FormDataEntryValue | null) => String(v ?? "").trim().toLowerCase().slice(0, 120);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

type Row = Profile & { password_hash: string | null; created_at?: string };

/** Attendee accounts in a space with this name (case-insensitive). Done in code: the local DB has no unique indexes. */
async function attendeesNamed(spaceId: string, name: string): Promise<Row[]> {
  const { data } = await db.from("profiles").select("*").eq("space_id", spaceId).eq("role", "student");
  return ((data ?? []) as Row[])
    .filter((p) => same(p.name, name))
    .sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
}

async function adminsWithEmail(email: string): Promise<Row[]> {
  const { data } = await db.from("profiles").select("*").eq("role", "admin");
  return ((data ?? []) as Row[])
    .filter((p) => p.email && same(p.email, email))
    .sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
}

async function signInto(profile: Row | Profile, spaceId: string | null) {
  await attachAccount(publicProfile(profile));
  if (spaceId) await setCurrentSpace(spaceId);
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------------------
// Attendees: /join/<CODE>
// ---------------------------------------------------------------------------

/** One form for both cases: a new name creates the account, an existing name + right password signs in. */
export async function joinWithPassword(_: AuthState, form: FormData): Promise<AuthState> {
  const space = await spaceByCode(String(form.get("code") ?? ""));
  if (!space) return { error: "This code isn't valid." };

  const name = cleanName(form.get("name"));
  const password = String(form.get("password") ?? "");
  if (!name) return { error: "Enter your name.", name };
  if (!password) return { error: "Enter a password.", name };

  const key = `join:${space.id}:${name.toLowerCase()}`;
  if (isLimited(key)) return { error: TOO_MANY, name };

  const [existing] = await attendeesNamed(space.id, name);
  if (existing) {
    if (!(await verifyPassword(password, existing.password_hash))) {
      recordFailure(key);
      return { error: "That name is taken here. Wrong password?", name };
    }
    clearFailures(key);
    await signInto(existing, space.id);
    redirect("/");
  }

  if (hasEnded(space)) return { error: "This event has ended, so new accounts can't be made here. Already have one? Use the same name and password.", name };
  if (password.length < MIN_PASSWORD) return { error: `Use at least ${MIN_PASSWORD} characters for your password.`, name };

  const id = `u_${randomUUID()}`;
  const { error } = await db.from("profiles").insert({
    id, name, role: "student", department: null, space_id: space.id, email: null, password_hash: await hashPassword(password),
  });
  if (error) return { error: "That name is taken here. Wrong password?", name }; // unique index race on Supabase

  // Two people picking the same name at the same moment: the earlier account wins.
  const [first] = await attendeesNamed(space.id, name);
  if (first && first.id !== id) {
    await db.from("profiles").delete().eq("id", id);
    return { error: "That name is taken here. Wrong password?", name };
  }

  await db.from("space_members").upsert({ space_id: space.id, user_id: id, role: "member" }, { onConflict: "space_id,user_id", ignoreDuplicates: true });
  await signInto({ id, name, role: "student", department: null, space_id: space.id, email: null }, space.id);
  redirect("/");
}

// ---------------------------------------------------------------------------
// Admins: /auth/admin
// ---------------------------------------------------------------------------

export async function adminSignIn(_: AuthState, form: FormData): Promise<AuthState> {
  const email = cleanEmail(form.get("email"));
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password.", email };

  const key = `admin:${email}`;
  if (isLimited(key)) return { error: TOO_MANY, email };

  const [admin] = await adminsWithEmail(email);
  if (!admin || !(await verifyPassword(password, admin.password_hash))) {
    recordFailure(key);
    return { error: "Wrong email or password.", email };
  }
  clearFailures(key);
  await signInto(admin, null);
  redirect("/admin");
}

export async function adminSignUp(_: AuthState, form: FormData): Promise<AuthState> {
  const name = cleanName(form.get("name"));
  const email = cleanEmail(form.get("email"));
  const password = String(form.get("password") ?? "");
  if (!name) return { error: "Enter your name.", name, email };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email.", name, email };
  if (password.length < 8) return { error: "Use at least 8 characters for your password.", name, email };
  if ((await adminsWithEmail(email)).length) return { error: "There's already an account with that email. Sign in instead.", name, email };

  const id = `u_${randomUUID()}`;
  const { error } = await db.from("profiles").insert({
    id, name, role: "admin", department: null, space_id: null, email, password_hash: await hashPassword(password),
  });
  if (error) return { error: "There's already an account with that email. Sign in instead.", name, email };

  const [first] = await adminsWithEmail(email);
  if (first && first.id !== id) {
    await db.from("profiles").delete().eq("id", id);
    return { error: "There's already an account with that email. Sign in instead.", name, email };
  }

  await signInto({ id, name, role: "admin", department: null, space_id: null, email }, null);
  redirect("/admin");
}

// ---------------------------------------------------------------------------
// Sign out
// ---------------------------------------------------------------------------

/** Sign this device out of the current account (admin first, as in the header), then go home. */
export async function signOut(): Promise<void> {
  const account = await currentAccount();
  if (account) {
    await detachAccount(account.id);
    if (account.role !== "admin") await setCurrentSpace(null);
  }
  revalidatePath("/", "layout");
  redirect("/");
}

/** Sign this device out of its admin account only. */
export async function signOutAdmin(): Promise<void> {
  const admin = await currentAdmin();
  if (admin) await detachAccount(admin.id);
  revalidatePath("/", "layout");
  redirect("/");
}

/** Sign this device out of its attendee account in the current space only. */
export async function signOutAttendee(): Promise<void> {
  const user = await currentUser();
  if (user) {
    await detachAccount(user.id);
    await setCurrentSpace(null);
  }
  revalidatePath("/", "layout");
  redirect("/");
}

// ---------------------------------------------------------------------------
// Deprecated: kept so the old header compiles until the new header lands.
// ---------------------------------------------------------------------------

/**
 * @deprecated The demo user switcher is gone. Local JSON DB only: signs this device in to a
 * seeded account by id (handy for testing). Does nothing against Supabase.
 */
export async function switchUser(id: string) {
  if (!usingLocalDb) return;
  const { data } = await db.from("profiles").select("*").eq("id", id).maybeSingle();
  if (!data) return;
  const p = publicProfile(data);
  await signInto(p, p.role === "admin" ? null : p.space_id ?? null);
  redirect(p.role === "admin" ? "/admin" : "/");
}

/** @deprecated Switch the current space. Only to a space this device has an attendee account in. */
export async function switchSpace(id: string) {
  if (!(await deviceAccounts()).some((a) => a.role !== "admin" && a.space_id === id)) return;
  await setCurrentSpace(id);
  revalidatePath("/", "layout");
}
