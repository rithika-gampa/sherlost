"use server";

import { revalidatePath } from "next/cache";
import { uploadPhoto } from "@/lib/supabase";
import { requireUser } from "@/lib/session";
import { imageFromFile } from "@/lib/ai";
import { runIntake } from "@/lib/agents/intake";
import * as flow from "@/lib/orchestrator";
import { CAMPUS_SPACE, type ItemProfile, type Kind } from "@/lib/types";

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

/** Step 2: user confirmed the profile. Saved in the user's own space; returns at once (matching runs in the background). */
export async function confirmReport(input: {
  kind: Kind;
  profile: ItemProfile;
  location: string;
  occurredAt: string;
  custody?: string;
  imageUrl: string | null;
  source: string;
}) {
  const user = await requireUser();
  const id = await flow.submitReport({
    spaceId: user.space_id ?? CAMPUS_SPACE,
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
