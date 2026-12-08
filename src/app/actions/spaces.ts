"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { requireAdmin } from "@/lib/session";
import { ownedSpace, uniqueJoinCode } from "@/lib/spaces";
import { CAMPUS } from "@/lib/campus";
import type { Profile, Space } from "@/lib/types";

/** What the space forms get back: an error message, or nothing (success redirects). */
export type SpaceFormState = { error?: string } | null;

type Fields = Pick<Space, "name" | "venue" | "custody" | "parent_id" | "starts_at" | "ends_at">;

/** Read and check the form. Kind is fixed after creation, so it is passed in. */
async function readFields(fd: FormData, kind: Space["kind"], admin: Profile, selfId?: string): Promise<Fields | string> {
  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ");
  const venue = String(fd.get("venue") ?? "");
  const custody = String(fd.get("custody") ?? "").trim().slice(0, 200) || null;
  if (name.length < 2 || name.length > 80) return "Give it a name (2 to 80 characters).";
  if (venue && !CAMPUS.some((l) => l.key === venue)) return "Pick a venue from the list.";
  if (kind === "event" && !venue) return "Pick a venue for the event.";

  if (kind === "campus") return { name, venue: venue || null, custody, parent_id: null, starts_at: null, ends_at: null };

  const parent = String(fd.get("parent_id") ?? "");
  if (parent) {
    const p = await ownedSpace(admin.id, parent);
    if (!p || p.kind !== "campus" || p.id === selfId) return "Pick one of your campuses, or none.";
  }
  const startsAt = new Date(String(fd.get("starts_at") ?? ""));
  const endsAt = new Date(String(fd.get("ends_at") ?? ""));
  if (isNaN(+startsAt) || isNaN(+endsAt)) return "Set when the event starts and ends.";
  if (endsAt <= startsAt) return "The event must end after it starts.";
  return { name, venue, custody, parent_id: parent || null, starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString() };
}

const failed = (e: unknown): SpaceFormState => ({ error: e instanceof Error ? e.message : "Something went wrong." });

export async function createSpace(_: SpaceFormState, fd: FormData): Promise<SpaceFormState> {
  const admin = await requireAdmin();
  const kind = fd.get("kind") === "event" ? "event" : "campus";
  const fields = await readFields(fd, kind, admin);
  if (typeof fields === "string") return { error: fields };

  const slug = fields.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || kind;
  const id = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
  try {
    const { error } = await db.from("spaces").insert({ id, kind, ...fields, join_code: await uniqueJoinCode(), created_by: admin.id });
    if (error) return { error: error.message };
  } catch (e) {
    return failed(e);
  }
  revalidatePath("/admin");
  redirect(`/admin/spaces/${id}`);
}

export async function updateSpace(id: string, _: SpaceFormState, fd: FormData): Promise<SpaceFormState> {
  const admin = await requireAdmin();
  const space = await ownedSpace(admin.id, id);
  if (!space) return { error: "Space not found." };
  const fields = await readFields(fd, space.kind, admin, id);
  if (typeof fields === "string") return { error: fields };
  const { error } = await db.from("spaces").update(fields).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/admin", "layout");
  return { error: undefined };
}

/** New code: the old QR code and link stop working immediately. */
export async function regenerateCode(id: string): Promise<SpaceFormState> {
  const admin = await requireAdmin();
  if (!(await ownedSpace(admin.id, id))) return { error: "Space not found." };
  try {
    const { error } = await db.from("spaces").update({ join_code: await uniqueJoinCode() }).eq("id", id);
    if (error) return { error: error.message };
  } catch (e) {
    return failed(e);
  }
  revalidatePath(`/admin/spaces/${id}`, "layout");
  return null;
}

/**
 * Delete a space and everything in it: its events (if a campus), accounts, reports, matches, claims, chats.
 * Supabase cascades this (migrations 001/002), but the local JSON DB doesn't, so do it explicitly, children first.
 * `confirmName` must equal the space's name (the in-page confirmation).
 */
export async function deleteSpace(id: string, confirmName: string): Promise<SpaceFormState> {
  const admin = await requireAdmin();
  const space = await ownedSpace(admin.id, id);
  if (!space) return { error: "Space not found." };
  if (confirmName.trim() !== space.name) return { error: "Type the space's name exactly to confirm." };

  const { data: children } = await db.from("spaces").select("id").eq("parent_id", id);
  const spaceIds = [id, ...(children ?? []).map((c) => c.id as string)];

  const [{ data: people }, { data: items }] = await Promise.all([
    db.from("profiles").select("id").in("space_id", spaceIds),
    db.from("items").select("id").in("space_id", spaceIds),
  ]);
  const profileIds = (people ?? []).map((p) => p.id as string);
  const itemIds = (items ?? []).map((i) => i.id as string);

  const ids = async (q: PromiseLike<{ data: { id: string }[] | null }>) => ((await q).data ?? []).map((r) => r.id);
  const matchIds = itemIds.length
    ? [...new Set([
        ...(await ids(db.from("matches").select("id").in("lost_id", itemIds))),
        ...(await ids(db.from("matches").select("id").in("found_id", itemIds))),
      ])]
    : [];
  const claimIds = [...new Set([
    ...(itemIds.length ? await ids(db.from("claims").select("id").in("found_id", itemIds)) : []),
    ...(matchIds.length ? await ids(db.from("claims").select("id").in("match_id", matchIds)) : []),
    ...(profileIds.length ? await ids(db.from("claims").select("id").in("claimant_id", profileIds)) : []),
  ])];

  const del = async (table: string, col: string, vals: string[]) => {
    if (!vals.length) return;
    const { error } = await db.from(table).delete().in(col, vals);
    if (error) throw new Error(`${table}: ${error.message}`);
  };
  try {
    await del("messages", "claim_id", claimIds);
    await del("agent_events", "claim_id", claimIds);
    await del("agent_events", "match_id", matchIds);
    await del("agent_events", "item_id", itemIds);
    await del("claims", "id", claimIds);
    await del("matches", "id", matchIds);
    await del("items", "id", itemIds);
    await del("notifications", "user_id", profileIds);
    await del("device_sessions", "profile_id", profileIds);
    await del("space_members", "space_id", spaceIds);
    if (profileIds.length) await db.from("items").update({ reporter_id: null }).in("reporter_id", profileIds);
    await del("profiles", "id", profileIds);
    await del("spaces", "id", spaceIds.slice(1));
    await del("spaces", "id", [id]);
  } catch (e) {
    return failed(e);
  }
  revalidatePath("/admin", "layout");
  redirect("/admin");
}
