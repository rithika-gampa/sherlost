"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { requireUser } from "@/lib/session";
import { isOrganiser } from "@/lib/spaces";
import * as flow from "@/lib/orchestrator";
import { CAMPUS_SPACE } from "@/lib/types";

export async function claimItem(foundId: string) {
  const user = await requireUser();
  const id = await flow.startClaim(foundId, user.id);
  redirect(`/claims/${id}`);
}

export async function answerClaim(claimId: string, answers: { id: string; answer: string }[]) {
  const user = await requireUser();
  const { data: c } = await db.from("claims").select("claimant_id").eq("id", claimId).single();
  if (c?.claimant_id !== user.id) throw new Error("Not your claim");
  await flow.submitAnswers(claimId, answers);
  revalidatePath(`/claims/${claimId}`);
}

async function requireAdmin() {
  if ((await requireUser()).role !== "admin") throw new Error("Administrators only");
}



/** Campus admins, or the organiser of the space the item belongs to. */
async function requireStaff(spaceId: string) {
  const user = await requireUser();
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
