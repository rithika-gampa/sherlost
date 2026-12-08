"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, uploadPhoto } from "@/lib/supabase";
import { currentUser, DEMO_USERS } from "@/lib/session";
import { imageFromFile } from "@/lib/ai";
import { runIntake } from "@/lib/agents/intake";
import * as flow from "@/lib/orchestrator";
import type { ItemProfile, Kind } from "@/lib/types";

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
}) {
  const user = await currentUser();
  const id = await flow.submitReport({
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

export async function adminDecide(claimId: string, decision: "approve" | "reject", instructions?: string) {
  await requireAdmin();
  await flow.decideClaim(claimId, decision, instructions);
  revalidatePath("/", "layout");
}

export async function adminHandover(claimId: string, fd: FormData) {
  await requireAdmin();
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
