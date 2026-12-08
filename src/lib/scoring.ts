/**
 * Deterministic, explainable match scoring. No LLM here: every point in the score
 * comes from a rule you can read. Gemini only adds a visual signal + extra evidence
 * for the top candidates (see agents/matching.ts).
 *
 * The score is a RANKING SIGNAL, not a probability of ownership.
 */
import { distance, locationName, walkMinutes } from "./campus";
import type { Evidence, Item, MatchState, ScoreBreakdown } from "./types";

export const WEIGHTS = {
  category: 0.15,
  color: 0.15,
  brand: 0.1,
  description: 0.15,
  features: 0.15,
  time: 0.15,
  location: 0.1,
  visual: 0.15,
} as const;

const STOP = new Set(
  "a an the and or of in on at to with for my its it is was has have near some small big very one this that from by i me lost found item".split(" ")
);

const COLORS = [
  "black", "white", "grey", "gray", "silver", "blue", "navy", "red", "maroon", "green", "olive", "yellow",
  "orange", "pink", "purple", "brown", "beige", "gold", "transparent", "teal",
];
const COLOR_FAMILY: Record<string, string> = { gray: "grey", silver: "grey", navy: "blue", maroon: "red", olive: "green", teal: "blue", beige: "brown", gold: "yellow" };

/**
 * Kinds of distinguishing feature: the evidence that separates look-alikes.
 * Words in one group describe the same kind of mark ("initials" ≈ "letters" ≈ "name").
 */
const MARKER_GROUPS: [string, string[]][] = [
  ["sticker", ["sticker", "decal"]],
  ["damage", ["scratch", "dent", "crack", "chip", "broken", "missing", "torn"]],
  ["writing", ["engrav", "name", "initial", "letter", "written"]],
  ["attachment", ["keychain", "charm", "carabiner", "ribbon", "badge", "pin"]],
  ["stain", ["stain", "paint", "ink", "mark"]],
  ["cover", ["cover", "case", "skin"]],
  ["handle", ["handle", "grip"]],
  ["screen", ["wallpaper", "lock-screen", "lock screen", "screen"]],
  ["label", ["tag", "label", "logo", "tape", "patch"]],
  ["strap", ["strap", "lanyard"]],
];
const MATERIALS = ["wood", "plastic", "metal", "steel", "leather", "silicone", "fabric", "rubber", "glass"];

export function tokens(s: string | null | undefined): string[] {
  return (s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .map((w) => w.replace(/(es|s)$/, ""));
}

function overlap(a: string[], b: string[]): number {
  const A = new Set(a), B = new Set(b);
  if (!A.size || !B.size) return 0;
  let hit = 0;
  A.forEach((w) => B.has(w) && hit++);
  return hit / Math.min(A.size, B.size);
}

function colorOf(s: string | null): string | null {
  if (!s) return null;
  const c = COLORS.find((c) => s.toLowerCase().includes(c));
  return c ? COLOR_FAMILY[c] ?? c : null;
}

function markerOf(feature: string): string | null {
  const f = feature.toLowerCase();
  return MARKER_GROUPS.find(([, words]) => words.some((w) => f.includes(w)))?.[0] ?? null;
}

function materialOf(s: string): string | null {
  return MATERIALS.find((m) => s.toLowerCase().includes(m)) ?? null;
}

function hoursBetween(lost: Item, found: Item) {
  return (new Date(found.occurred_at).getTime() - new Date(lost.occurred_at).getTime()) / 36e5;
}

function fmtHours(h: number) {
  const a = Math.abs(h);
  if (a < 1) return `${Math.round(a * 60)} min`;
  if (a < 48) return `${Math.round(a)} h`;
  return `${Math.round(a / 24)} days`;
}

export interface ScoreResult {
  score: number;
  baseScore: number; // before penalties: "how alike do they look on paper"
  breakdown: ScoreBreakdown;
  evidence: Evidence;
  hardConflict: boolean;
}

export function scorePair(lost: Item, found: Item, visual: number | null = null): ScoreResult {
  const ev: Evidence = { supporting: [], conflicting: [], missing: [] };
  let penalty = 0;
  let hardConflict = false;

  // Category
  const category = lost.category === found.category ? 1 : 0;
  if (category) ev.supporting.push(`Same category: ${lost.category}`);
  else {
    ev.conflicting.push(`Different category (${lost.category} vs ${found.category})`);
    hardConflict = true;
  }

  // Colour
  const lc = colorOf(lost.color), fc = colorOf(found.color);
  let color = 0.5;
  if (lc && fc) {
    if (lc === fc) {
      color = 1;
      ev.supporting.push(`Colour matches: ${found.color}`);
    } else {
      color = 0;
      penalty += 0.15;
      ev.conflicting.push(`Colour differs (${lost.color} vs ${found.color})`);
    }
  } else ev.missing.push("Colour not confirmed on both reports");

  // Brand
  let brand = 0.5;
  if (lost.brand && found.brand) {
    if (lost.brand.toLowerCase() === found.brand.toLowerCase()) {
      brand = 1;
      ev.supporting.push(`Brand matches: ${found.brand}`);
    } else {
      brand = 0;
      penalty += 0.2;
      ev.conflicting.push(`Brand differs (${lost.brand} vs ${found.brand})`);
    }
  } else if (lost.brand || found.brand) ev.missing.push(`Brand only known on one report (${lost.brand ?? found.brand})`);

  // Free-text description
  const description = overlap(
    tokens(`${lost.title} ${lost.description} ${lost.material}`),
    tokens(`${found.title} ${found.description} ${found.material}`)
  );

  // Distinguishing features: compare by marker type (sticker vs sticker), then by detail
  const lf = [...lost.public_features, ...lost.private_features];
  const ff = [...found.public_features, ...found.private_features];
  let featureHits = 0, featureChecks = 0, confirmed = 0;
  for (const l of lf) {
    const m = markerOf(l);
    if (!m) continue;
    featureChecks++;
    const counterpart = ff.find((f) => markerOf(f) === m);
    if (!counterpart) {
      ev.missing.push(`Owner mentions "${l}" — not recorded on the found item`);
      continue;
    }
    const lCol = colorOf(l), fCol = colorOf(counterpart);
    const lMat = materialOf(l), fMat = materialOf(counterpart);
    if ((lCol && fCol && lCol !== fCol) || (lMat && fMat && lMat !== fMat)) {
      penalty += 0.2;
      ev.conflicting.push(`${cap(m)} differs: "${l}" vs "${counterpart}"`);
    } else {
      featureHits += overlap(tokens(l), tokens(counterpart)) >= 0.5 ? 1 : 0.7;
      confirmed++;
      ev.supporting.push(`Unique ${m} on both: "${counterpart}"`);
    }
  }
  // A mark the finder didn't record isn't a contradiction (they may not have noticed), so it
  // only weakly lowers the score; it becomes a verification question instead.
  const unrecorded = featureChecks - confirmed - ev.conflicting.filter((c) => c.includes(" differs: ")).length;
  const features = featureChecks ? (featureHits + 0.35 * unrecorded) / featureChecks : 0.4;
  if (!featureChecks) ev.missing.push("No distinguishing marks (stickers, scratches, engravings) described");

  // Time: an item cannot be found long before it was lost
  const h = hoursBetween(lost, found);
  let time: number;
  if (h < -2) {
    time = 0;
    hardConflict = true;
    ev.conflicting.push(`Found ${fmtHours(h)} BEFORE it was reported lost`);
  } else if (h < 0) {
    time = 0.6;
    ev.supporting.push("Times overlap within the reporting margin");
  } else {
    time = h <= 6 ? 1 : h <= 24 ? 0.85 : h <= 72 ? 0.6 : h <= 168 ? 0.4 : 0.2;
    ev.supporting.push(`Found ${fmtHours(h)} after it was lost`);
  }

  // Location: items move, so distance lowers the score but never rules a match out
  const d = distance(lost.location, found.location);
  const location = d <= 100 ? 1 : d <= 300 ? 0.8 : d <= 600 ? 0.5 : 0.3;
  if (lost.location === found.location) ev.supporting.push(`Same place: ${locationName(found.location)}`);
  else
    ev.supporting.push(
      `${locationName(lost.location)} → ${locationName(found.location)}: ~${walkMinutes(lost.location, found.location)} min walk`
    );

  const breakdown: ScoreBreakdown = { category, color, brand, description, features, time, location, visual, penalty };
  const parts: [number, number][] = [
    [category, WEIGHTS.category],
    [color, WEIGHTS.color],
    [brand, WEIGHTS.brand],
    [description, WEIGHTS.description],
    [features, WEIGHTS.features],
    [time, WEIGHTS.time],
    [location, WEIGHTS.location],
  ];
  if (visual !== null) parts.push([visual, WEIGHTS.visual]);
  const wsum = parts.reduce((s, [, w]) => s + w, 0);
  const baseScore = parts.reduce((s, [v, w]) => s + v * w, 0) / wsum;
  const score = Math.max(0, Math.min(1, baseScore - Math.min(penalty, 0.5)));

  return { score, baseScore, breakdown, evidence: dedupe(ev), hardConflict };
}

export function stateFor(r: { score: number; hardConflict: boolean; evidence: Evidence; breakdown: ScoreBreakdown }): MatchState | null {
  if (r.hardConflict) return "rejected";
  // "Strong" needs at least one confirmed distinguishing mark: looking alike is never enough.
  if (r.score >= 0.72 && r.evidence.conflicting.length === 0 && r.evidence.supporting.some((s) => s.startsWith("Unique "))) return "strong";
  if (r.score >= 0.5) return "possible";
  if (r.score >= 0.38 && r.evidence.conflicting.length === 0) return "weak";
  return null; // not worth showing
}

/** Keep look-alikes that were ruled out: they prove the engine doesn't just match on looks. */
export function worthStoring(r: ScoreResult, state: MatchState | null): boolean {
  if (state === "rejected") return r.baseScore >= 0.5 && r.breakdown.category === 1;
  return state !== null;
}

function dedupe(ev: Evidence): Evidence {
  const u = (a: string[]) => [...new Set(a)];
  return { supporting: u(ev.supporting), conflicting: u(ev.conflicting), missing: u(ev.missing) };
}

function cap(s: string) {
  return s[0].toUpperCase() + s.slice(1);
}
