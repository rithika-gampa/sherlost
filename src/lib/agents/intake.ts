import "server-only";
import { z } from "zod";
import { askJson, type ImagePart } from "../ai";
import { CATEGORIES, type ItemProfile, type Kind } from "../types";
import { tokens } from "../scoring";

/**
 * INTAKE AGENT
 * Input:  photo and/or free-text description.
 * Output: a structured ItemProfile. Distinguishing details are split into
 *         public_features (safe to list) and private_features (kept hidden and later
 *         used by the Verification Agent to question claimants).
 */

const ProfileSchema = z.object({
  title: z.string().min(2).max(80),
  category: z.string(),
  color: z.string().nullable(),
  brand: z.string().nullable(),
  material: z.string().nullable(),
  public_features: z.array(z.string()).max(6),
  private_features: z.array(z.string()).max(6),
  description: z.string(),
  missing_info: z.array(z.string()).max(4),
});

export async function runIntake(input: { kind: Kind; text: string; image?: ImagePart | null }): Promise<{
  profile: ItemProfile;
  source: "ai" | "rules";
}> {
  const prompt = `You are the Intake Agent of a campus lost-and-found system.
A user is reporting a ${input.kind.toUpperCase()} item. ${input.image ? "A photo is attached." : "No photo."}
User's words: """${input.text || "(none)"}"""

Extract a structured profile. Rules:
- category: exactly one of ${JSON.stringify(CATEGORIES)}
- title: short, generic, e.g. "Black steel water bottle". Never include names, ID numbers or unique marks in the title.
- color: main colour in plain words, or null. brand: only if visible or stated, else null. material: or null.
- public_features: generic visible traits anyone could see in a listing (shape, size, finish). 0-4 items.
- private_features: UNIQUE identifying details an owner would know: stickers (with colour/design/position),
  scratches, dents, engravings, names/initials, keychains, case/cover, phone wallpaper, contents of a bag/wallet.
  These are hidden from the public and used to verify ownership. Be specific (e.g. "Green leaf sticker near the base").
- Only state what is visible in the photo or written by the user. Do not invent details.
- description: one or two plain sentences combining photo + text.
- missing_info: up to 3 short questions to ask the user that would most improve matching
  (e.g. "Any stickers, scratches or engravings?", "What brand is it?"). Empty if nothing important is missing.

Return JSON with keys: title, category, color, brand, material, public_features, private_features, description, missing_info.`;

  // The user is waiting on this step: cap it, the rules fallback below is instant.
  const ai = await askJson(prompt, ProfileSchema, input.image ? [input.image] : [], { label: "intake", deadlineMs: 20_000 });
  if (ai) {
    const category = (CATEGORIES as readonly string[]).includes(ai.category) ? ai.category : guessCategory(input.text);
    return { profile: { ...ai, category }, source: "ai" };
  }
  return { profile: ruleBasedProfile(input.text, !!input.image), source: "rules" };
}

// ---------- Fallback when no model is available: keyword extraction ----------

const CATEGORY_WORDS: [string, string[]][] = [
  ["Bottles", ["bottle", "flask", "tumbler", "sipper"]],
  ["Electronics", ["phone", "laptop", "airpod", "earbud", "earphone", "headphone", "charger", "calculator", "watch", "tablet", "ipad", "mouse", "powerbank"]],
  ["Bags", ["bag", "backpack", "pouch", "tote", "sling"]],
  ["ID & Cards", ["id card", "idcard", "card", "license", "pass"]],
  ["Wallets", ["wallet", "purse"]],
  ["Keys", ["key", "keys"]],
  ["Books & Stationery", ["book", "notebook", "pen", "diary", "file", "register"]],
  ["Clothing", ["hoodie", "jacket", "sweater", "cap", "shirt", "scarf"]],
  ["Accessories", ["umbrella", "spectacles", "glasses", "ring", "bracelet", "chain", "band"]],
];
const BRANDS = ["apple", "samsung", "milton", "boat", "casio", "hp", "dell", "lenovo", "nike", "adidas", "puma", "wildcraft", "skybags", "american tourister", "oneplus", "jbl", "sony", "cello", "decathlon", "titan", "fastrack"];
const COLORS = ["black", "white", "grey", "gray", "silver", "blue", "navy", "red", "maroon", "green", "yellow", "orange", "pink", "purple", "brown", "beige", "gold"];
const MARKERS = ["sticker", "scratch", "dent", "crack", "keychain", "engrav", "name", "initial", "tag", "strap", "charm", "cover", "case", "patch", "wallpaper"];

const BRAND_CASE: Record<string, string> = { jbl: "JBL", hp: "HP", boat: "boAt", oneplus: "OnePlus" };

/** Longest keyword found in the text, so "headphones" wins over "phone". */
function bestWord(t: string): [string, string] | null {
  let best: [string, string] | null = null;
  for (const [cat, words] of CATEGORY_WORDS)
    for (const w of words) if (t.includes(w) && (!best || w.length > best[1].length)) best = [cat, w];
  return best;
}

function guessCategory(text: string): string {
  return bestWord(text.toLowerCase())?.[0] ?? "Other";
}

function ruleBasedProfile(text: string, hasImage: boolean): ItemProfile {
  const t = text.toLowerCase();
  const category = guessCategory(text);
  const color = COLORS.find((c) => t.includes(c)) ?? null;
  const brandRaw = BRANDS.find((b) => t.includes(b));
  const brand = brandRaw ? BRAND_CASE[brandRaw] ?? brandRaw.replace(/\b\w/g, (c) => c.toUpperCase()) : null;
  const sentences = text.split(/[.,;]| and | with /i).map((s) => s.trim()).filter(Boolean);
  const private_features = sentences.filter((s) => MARKERS.some((m) => s.toLowerCase().includes(m))).slice(0, 4);
  const noun = bestWord(t)?.[1] ?? "item";
  const title = [color, brand, noun].filter(Boolean).join(" ").replace(/^\w/, (c) => c.toUpperCase());

  const missing_info: string[] = [];
  if (!private_features.length) missing_info.push("Any stickers, scratches, engravings or keychains?");
  if (!brand) missing_info.push("Do you know the brand or model?");
  if (!hasImage) missing_info.push("Can you add a photo (even a similar one from the web)?");

  return {
    title: title || "Unidentified item",
    category,
    color: color ? color[0].toUpperCase() + color.slice(1) : null,
    brand,
    material: null,
    public_features: [],
    private_features,
    description: text.trim() || "Item reported without a description.",
    missing_info: missing_info.slice(0, 3),
  };
}

export { tokens };
