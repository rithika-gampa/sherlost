"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { requireUser, DEMO_USERS } from "@/lib/session";
import { hasEnded, spaceByCode } from "@/lib/spaces";

export async function switchUser(id: string) {
  if (!DEMO_USERS.some((u) => u.id === id)) return;
  (await cookies()).set("lf_user", id, { path: "/", httpOnly: true, sameSite: "lax" });
  const u = DEMO_USERS.find((u) => u.id === id)!;
  redirect(u.role === "admin" ? "/admin" : "/");
}

/** QR landing: add the current user to the event and make it their current space. */
export async function joinSpace(code: string) {
  const user = await requireUser();
  const space = await spaceByCode(code);
  if (!space || hasEnded(space)) throw new Error("This event code is not valid any more");
  await db.from("space_members").upsert({ space_id: space.id, user_id: user.id, role: "member" }, { onConflict: "space_id,user_id", ignoreDuplicates: true });
  (await cookies()).set("lf_space", space.id, { path: "/", httpOnly: true, sameSite: "lax" });
  revalidatePath("/", "layout");
  redirect("/");
}

export async function switchSpace(id: string) {
  (await cookies()).set("lf_space", id, { path: "/", httpOnly: true, sameSite: "lax" });
  revalidatePath("/", "layout");
}
