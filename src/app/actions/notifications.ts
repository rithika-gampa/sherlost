"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { currentAccount } from "@/lib/session";

/** Works for attendees and admins (the bell is in the shared header). */
export async function markAllRead() {
  const user = await currentAccount();
  if (!user) return;
  await db.from("notifications").update({ read: true }).eq("user_id", user.id).eq("read", false);
  revalidatePath("/", "layout");
}
