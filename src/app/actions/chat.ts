"use server";

import { db } from "@/lib/supabase";
import { notify, requireUser } from "@/lib/session";
import { getClaimView, getMessages, roleIn } from "@/lib/claims";

export type ChatMessage = { id: string; mine: boolean; body: string; created_at: string };

/** Only the two parties, and only once the finder has accepted. */
async function party(claimId: string, forSending: boolean) {
  const user = await requireUser();
  const c = await getClaimView(claimId);
  const role = c ? roleIn(c, user.id) : null;
  if (!c || !role) return null;
  if (forSending ? c.status !== "connected" : c.status !== "connected" && c.status !== "returned") return null;
  return { user, c, role };
}

export async function fetchMessages(claimId: string, since?: string): Promise<ChatMessage[]> {
  const p = await party(String(claimId), false);
  if (!p) return [];
  const rows = await getMessages(p.c.id, typeof since === "string" ? since : undefined);
  return rows.map((m) => ({ id: m.id, mine: m.sender_id === p.user.id, body: m.body, created_at: m.created_at }));
}

export async function sendMessage(claimId: string, body: string): Promise<{ ok: true; message: ChatMessage } | { ok: false; error: string }> {
  const text = String(body ?? "").trim();
  if (text.length < 1 || text.length > 1000) return { ok: false, error: "Messages are 1 to 1000 characters." };
  const p = await party(String(claimId), true);
  if (!p) return { ok: false, error: "This chat is closed." };

  const { data, error } = await db.from("messages").insert({ claim_id: p.c.id, sender_id: p.user.id, body: text }).select().single();
  if (error || !data) return { ok: false, error: "Couldn't send. Try again." };

  // One unread "new message" notification at a time, so a busy chat doesn't flood the bell.
  const other = p.role === "claimant" ? p.c.found.reporter_id : p.c.claimant_id;
  const link = `/claims/${p.c.id}`;
  if (other) {
    const { data: pending } = await db.from("notifications").select("id").eq("user_id", other).eq("link", link).eq("title", "New message").eq("read", false).limit(1);
    if (!pending?.length) await notify(other, "New message", `${p.user.name}: ${text.slice(0, 80)}`, link);
  }
  return { ok: true, message: { id: data.id, mine: true, body: data.body, created_at: data.created_at } };
}
