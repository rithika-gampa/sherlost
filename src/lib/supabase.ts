import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { localDb } from "./localdb";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const usingLocalDb = !url || !serviceKey;
if (usingLocalDb) console.warn("[db] No Supabase keys in .env.local: using the local JSON database (.data/db.json)");

/** Server-only client. Bypasses RLS — never import this into a client component. */
export const db: SupabaseClient = usingLocalDb
  ? (localDb as unknown as SupabaseClient)
  : createClient(url!, serviceKey!, { auth: { persistSession: false } });

export const BUCKET = "item-photos";

export async function uploadPhoto(file: File): Promise<string> {
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await db.storage
    .from(BUCKET)
    .upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type || "image/jpeg" });
  if (error) throw error;
  return db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
