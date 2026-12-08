"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { requireUser } from "@/lib/session";
import { makeJoinCode } from "@/lib/spaces";
import { CAMPUS } from "@/lib/campus";
import { CAMPUS_SPACE } from "@/lib/types";

export async function createEvent(fd: FormData) {
  const user = await requireUser();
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
