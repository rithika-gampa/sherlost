"use server";

import { adminSignIn, joinWithPassword } from "@/app/actions/auth";
import { DEMO_ADMIN, DEMO_ATTENDEES, DEMO_PASSWORD } from "@/lib/demo";

/**
 * One-click sign-in to a public demo account. Only the accounts listed in src/lib/demo.ts are accepted,
 * and it goes through the normal sign-in actions (same checks, same rate limit).
 */
export async function demoSignIn(form: FormData): Promise<void> {
  const who = String(form.get("who") ?? "");
  const creds = new FormData();
  creds.set("password", DEMO_PASSWORD);

  if (who === "admin") {
    creds.set("email", DEMO_ADMIN.email);
    await adminSignIn(null, creds);
    return;
  }
  const attendee = DEMO_ATTENDEES.find((a) => `${a.code}:${a.name}` === who);
  if (!attendee) return;
  creds.set("code", attendee.code);
  creds.set("name", attendee.name);
  await joinWithPassword(null, creds);
}
