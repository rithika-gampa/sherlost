import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { localDb } from "./localdb";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const usingLocalDb = !url || !serviceKey;

// One client per server process. In dev, hot reloads re-run this module, so the client is kept on
// globalThis; otherwise every edit would leave another client (and its sockets) behind.
const g = globalThis as unknown as { __lfDb?: SupabaseClient; __lfDbWarned?: boolean };

function makeClient(): SupabaseClient {
  if (usingLocalDb) {
    if (!g.__lfDbWarned) console.warn("[db] No Supabase keys in .env.local: using the local JSON database (.data/db.json)");
    g.__lfDbWarned = true;
    return localDb as unknown as SupabaseClient;
  }
  return createClient(url!, serviceKey!, {
    // Server-side service client: no session storage, no token refresh timers.
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** Server-only client. Bypasses RLS — never import this into a client component. */
export const db: SupabaseClient = (g.__lfDb ??= makeClient());

export const BUCKET = "item-photos";

// ---------- photos ----------

/** Longest side of a stored / analysed photo. Phone photos are 3–6 MB at 4000 px; 1280 px JPEG is ~150 KB. */
const MAX_SIDE = 1280;

type Shrunk = { buffer: Buffer; mimeType: string; ext: string };
const shrinkCache = new WeakMap<File, Promise<Shrunk>>();

/**
 * Downscale a photo to MAX_SIDE and re-encode as JPEG (EXIF rotation applied), using sharp, which
 * ships with Next.js. Falls back to the original bytes if sharp is missing or the image is odd.
 * Memoised per File, so the upload and the Intake Agent share one resize.
 */
export function shrinkPhoto(file: File): Promise<Shrunk> {
  let p = shrinkCache.get(file);
  if (!p) {
    p = (async () => {
      const original = Buffer.from(await file.arrayBuffer());
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      return shrinkBuffer(original, file.type || "image/jpeg", ext);
    })();
    shrinkCache.set(file, p);
  }
  return p;
}

/** Same as shrinkPhoto for bytes already in memory (e.g. an older full-size photo fetched for matching). */
export async function shrinkBuffer(original: Buffer, mimeType: string, ext = "jpg"): Promise<Shrunk> {
  const fallback = { buffer: original, mimeType, ext };
  if (mimeType === "image/gif" || original.length < 200_000) return fallback;
  try {
    const sharp = (await import("sharp")).default;
    const buffer = await sharp(original, { failOn: "none" })
      .rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer();
    return buffer.length < original.length ? { buffer, mimeType: "image/jpeg", ext: "jpg" } : fallback;
  } catch (e) {
    console.warn("[photo] resize skipped:", (e as Error).message.slice(0, 120));
    return fallback;
  }
}

export async function uploadPhoto(file: File): Promise<string> {
  const photo = await shrinkPhoto(file);
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${photo.ext}`;
  const { error } = await db.storage
    .from(BUCKET)
    // File names are unique and never overwritten, so browsers and the CDN may cache them for a year.
    .upload(path, photo.buffer, { contentType: photo.mimeType, cacheControl: "31536000" });
  if (error) throw error;
  return db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
