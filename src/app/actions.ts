"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, uploadPhoto } from "@/lib/supabase";
import { currentUser, DEMO_USERS } from "@/lib/session";
import { imageFromFile } from "@/lib/ai";
import { runIntake } from "@/lib/agents/intake";
import * as flow from "@/lib/orchestrator";
import { getSpace, isLive, isOrganiser, makeJoinCode, spaceByCode, hasEnded } from "@/lib/spaces";
import { CAMPUS } from "@/lib/campus";
import { CAMPUS_SPACE, type ItemProfile, type Kind } from "@/lib/types";

export async function switchUser(id: string) {
  if (!DEMO_USERS.some((u) => u.id === id)) return;
  (await cookies()).set("lf_user", id, { path: "/", httpOnly: true, sameSite: "lax" });
  const u = DEMO_USERS.find((u) => u.id === id)!;
  redirect(u.role === "admin" ? "/admin" : "/");
}

/** Step 1 of reporting: Intake Agent reads the photo + text and proposes a profile. */
export async function analyzeReport(fd: FormData): Promise<
  { ok: true; profile: ItemProfile; source: string; imageUrl: string | null } | { ok: false; error: string }
> {
  try {
    const kind = fd.get("kind") as Kind;
    const text = String(fd.get("text") ?? "");
    const file = fd.get("photo");
    const photo = file instanceof File && file.size > 0 ? file : null;
    if (!photo && text.trim().length < 3) return { ok: false, error: "Add a photo or a short description." };

    const [image, imageUrl] = await Promise.all([
      photo ? imageFromFile(photo) : null,
      photo ? uploadPhoto(photo).catch((e) => (console.warn("[upload]", e.message), null)) : null,
    ]);
    const { profile, source } = await runIntake({ kind, text, image });
    return { ok: true, profile, source, imageUrl };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Step 2: user confirmed/edited the profile; save it and let the agents take over. */
export async function confirmReport(input: {
  kind: Kind;
  profile: ItemProfile;
  location: string;
  occurredAt: string;
  custody?: string;
  imageUrl: string | null;
  source: string;
  spaceId?: string;
}) {
  const user = await currentUser();
  const space = input.spaceId && input.spaceId !== CAMPUS_SPACE ? await getSpace(input.spaceId) : null;
  const spaceId = space && isLive(space) ? space.id : CAMPUS_SPACE;
  const id = await flow.submitReport({
    spaceId,
    kind: input.kind,
    reporterId: user.id,
    profile: input.profile,
    location: input.location,
    occurredAt: input.occurredAt,
    custody: input.custody,
    imageUrl: input.imageUrl,
    intakeSource: input.source,
  });
  revalidatePath("/", "layout");
  return id;
}

export async function claimItem(foundId: string) {
  const user = await currentUser();
  const id = await flow.startClaim(foundId, user.id);
  redirect(`/claims/${id}`);
}

export async function answerClaim(claimId: string, answers: { id: string; answer: string }[]) {
  const user = await currentUser();
  const { data: c } = await db.from("claims").select("claimant_id").eq("id", claimId).single();
  if (c?.claimant_id !== user.id) throw new Error("Not your claim");
  await flow.submitAnswers(claimId, answers);
  revalidatePath(`/claims/${claimId}`);
}

async function requireAdmin() {
  if ((await currentUser()).role !== "admin") throw new Error("Administrators only");
}

/** Campus admins, or the organiser of the space the item belongs to. */
async function requireStaff(spaceId: string) {
  const user = await currentUser();
  if (user.role === "admin") return user;
  if (spaceId !== CAMPUS_SPACE && (await isOrganiser(user.id, spaceId))) return user;
  throw new Error("Only the Lost & Found office or this event's organisers can do that");
}
async function claimSpace(claimId: string) {
  const { data } = await db.from("claims").select("found:items!claims_found_id_fkey(space_id)").eq("id", claimId).single();
  return ((data?.found as unknown as { space_id: string } | null)?.space_id) ?? CAMPUS_SPACE;
}

export async function adminDecide(claimId: string, decision: "approve" | "reject", instructions?: string) {
  await requireStaff(await claimSpace(claimId));
  await flow.decideClaim(claimId, decision, instructions);
  revalidatePath("/", "layout");
}

export async function adminHandover(claimId: string, fd: FormData) {
  await requireStaff(await claimSpace(claimId));
  await flow.recordHandover(claimId, {
    received_by: String(fd.get("received_by") ?? ""),
    id_checked: fd.get("id_checked") === "on",
    notes: String(fd.get("notes") ?? ""),
  });
  revalidatePath("/", "layout");
}

export async function adminDismissMatch(matchId: string) {
  await requireAdmin();
  await flow.rejectMatch(matchId);
  revalidatePath("/", "layout");
}

export async function markAllRead() {
  const user = await currentUser();
  await db.from("notifications").update({ read: true }).eq("user_id", user.id).eq("read", false);
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------------------
// Event spaces
// ---------------------------------------------------------------------------

export async function switchSpace(id: string) {
  (await cookies()).set("lf_space", id, { path: "/", httpOnly: true, sameSite: "lax" });
  revalidatePath("/", "layout");
}

/** QR landing: add the current user to the event and make it their current space. */
export async function joinSpace(code: string) {
  const user = await currentUser();
  const space = await spaceByCode(code);
  if (!space || hasEnded(space)) throw new Error("This event code is not valid any more");
  await db.from("space_members").upsert({ space_id: space.id, user_id: user.id, role: "member" }, { onConflict: "space_id,user_id", ignoreDuplicates: true });
  (await cookies()).set("lf_space", space.id, { path: "/", httpOnly: true, sameSite: "lax" });
  revalidatePath("/", "layout");
  redirect("/");
}

export async function createEvent(fd: FormData) {
  const user = await currentUser();
  const name = String(fd.get("name") ?? "").trim();
  const venue = String(fd.get("venue") ?? "");
  const startsAt = new Date(String(fd.get("starts_at")));
  const endsAt = new Date(String(fd.get("ends_at")));
  const custody = String(fd.get("custody") ?? "").trim() || "Event help desk";
  if (name.length < 3) throw new Error("Give the event a name");
  if (!CAMPUS.some((l) => l.key === venue)) throw new Error("Pick a venue");
  if (isNaN(+startsAt) || isNaN(+endsAt) || endsAt <= startsAt) throw new Error("The event must end after it starts");

  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "event";
  const id = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
  const { error } = await db.from("spaces").insert({
    id, name, kind: "event", parent_id: CAMPUS_SPACE, venue, custody,
    starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), join_code: makeJoinCode(), created_by: user.id,
  });
  if (error) throw new Error(error.message);
  await db.from("space_members").insert({ space_id: id, user_id: user.id, role: "organiser" });
  (await cookies()).set("lf_space", id, { path: "/", httpOnly: true, sameSite: "lax" });
  revalidatePath("/", "layout");
  redirect(`/events/${id}`);
}
