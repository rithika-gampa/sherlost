"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { getClaimView, roleIn } from "@/lib/claims";
import * as flow from "@/lib/orchestrator";
import type { LocationAnswer } from "@/lib/types";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** Turn expected failures into a message for the form; anything else is a real error. */
async function attempt(fn: () => Promise<unknown>): Promise<ActionResult> {
  try {
    await fn();
    return { ok: true };
  } catch (e) {
    if (e instanceof flow.FlowError) return { ok: false, error: e.message };
    throw e;
  }
}

async function asClaimant(claimId: string) {
  const user = await requireUser();
  const c = await getClaimView(claimId);
  if (!c || roleIn(c, user.id) !== "claimant") throw new flow.FlowError("Not your claim.");
  return user;
}

/** "Is this yours? Verify" on /matches/<id>. Also used for the one retry after a failed location step. */
export async function startClaimAction(matchId: string): Promise<ActionResult> {
  const user = await requireUser();
  let id: string;
  try {
    id = await flow.startClaimFromMatch(matchId, user.id);
  } catch (e) {
    if (e instanceof flow.FlowError) return { ok: false, error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  redirect(`/claims/${id}`);
}

export async function submitLocationAction(claimId: string, answer: LocationAnswer): Promise<ActionResult> {
  const res = await attempt(async () => {
    await asClaimant(claimId);
    await flow.submitLocation(claimId, {
      places: Array.isArray(answer?.places) ? answer.places.map(String) : [],
      unsure: !!answer?.unsure,
      last_seen_at: answer?.last_seen_at ? String(answer.last_seen_at) : undefined,
    });
  });
  revalidatePath(`/claims/${claimId}`);
  return res;
}

export async function submitAnswersAction(claimId: string, answers: { id: string; answer: string }[]): Promise<ActionResult> {
  const res = await attempt(async () => {
    await asClaimant(claimId);
    await flow.submitAnswers(claimId, Array.isArray(answers) ? answers.map((a) => ({ id: String(a?.id), answer: String(a?.answer ?? "") })) : []);
  });
  revalidatePath("/", "layout");
  return res;
}

export async function finderDecideAction(claimId: string, decision: "accepted" | "declined"): Promise<ActionResult> {
  const res = await attempt(async () => {
    if (decision !== "accepted" && decision !== "declined") throw new flow.FlowError("Unknown decision.");
    const user = await requireUser();
    await flow.finderDecide(claimId, user.id, decision);
  });
  revalidatePath("/", "layout");
  return res;
}

export async function markReturnedAction(claimId: string): Promise<ActionResult> {
  const res = await attempt(async () => {
    const user = await requireUser();
    await flow.markReturned(claimId, user.id);
  });
  revalidatePath("/", "layout");
  return res;
}
