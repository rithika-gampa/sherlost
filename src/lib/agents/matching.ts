import "server-only";
import { z } from "zod";
import { db } from "../supabase";
import { askJson, imageFromUrl } from "../ai";
import { scorePair, stateFor, worthStoring, type ScoreResult } from "../scoring";
import type { Evidence, Item, MatchState } from "../types";

/**
 * MATCHING AGENT
 * Stage 1 (every candidate): deterministic scoring in scoring.ts: fast, free and explainable.
 * Stage 2 (top 3 only):      the vision model looks at both photos + both records and returns a visual
 *                            similarity plus concrete supporting / conflicting evidence.
 * The LLM never decides alone: its output is one weighted signal and a list of evidence.
 */

const VisualSchema = z.object({
  visual_similarity: z.number().min(0).max(1),
  supporting: z.array(z.string()).max(5),
  conflicting: z.array(z.string()).max(5),
  missing: z.array(z.string()).max(4),
});

async function visualCompare(lost: Item, found: Item) {
  const imgs = (await Promise.all([lost.image_url, found.image_url].map((u) => (u ? imageFromUrl(u) : null)))).filter(
    (x): x is NonNullable<typeof x> => x !== null
  );
  const strip = (i: Item) => ({
    title: i.title, category: i.category, color: i.color, brand: i.brand, material: i.material,
    features: [...i.public_features, ...i.private_features], description: i.description,
  });
  const prompt = `You are the Matching Agent of a campus lost-and-found system. Compare a LOST report with a FOUND report.
${imgs.length === 2 ? "Image 1 is the LOST item photo, image 2 is the FOUND item photo." : imgs.length === 1 ? "Only one photo is available." : "No photos available."}
LOST: ${JSON.stringify(strip(lost))}
FOUND: ${JSON.stringify(strip(found))}

Two items that look alike are NOT necessarily the same physical object. Mass-produced items look identical.
Focus on individual characteristics: stickers, marks, wear, accessories, contents.
Return JSON:
- visual_similarity: 0..1, how alike the two objects look (0.5 if a photo is missing)
- supporting: concrete facts that suggest it is the SAME object (max 4, short)
- conflicting: concrete facts that suggest DIFFERENT objects (max 4, short). Only real contradictions.
- missing: what is unknown and should be asked to verify (max 3, short)
Cite only what is in the records or clearly visible. Do not speculate.`;
  return askJson(prompt, VisualSchema, imgs);
}

export interface MatchOutcome {
  lost: Item;
  found: Item;
  result: ScoreResult;
  state: MatchState;
  usedVision: boolean;
}

/** Match one newly submitted item against all open items of the opposite kind. */
export async function runMatching(item: Item): Promise<MatchOutcome[]> {
  const other = item.kind === "lost" ? "found" : "lost";
  const { data: candidates } = await db.from("items").select("*").eq("kind", other).in("status", ["open", "matched"]);
  if (!candidates?.length) return [];

  const pair = (c: Item) => (item.kind === "lost" ? { lost: item, found: c } : { lost: c, found: item });

  // Stage 1: deterministic
  const scored = (candidates as Item[])
    .map((c) => {
      const p = pair(c);
      return { ...p, result: scorePair(p.lost, p.found) };
    })
    .filter((s) => s.result.baseScore >= 0.38)
    .sort((a, b) => b.result.baseScore - a.result.baseScore)
    .slice(0, 8);

  // Stage 2: vision model on the top 3 look-alikes
  const outcomes: MatchOutcome[] = [];
  for (const [i, s] of scored.entries()) {
    let result = s.result;
    let usedVision = false;
    if (i < 3) {
      const v = await visualCompare(s.lost, s.found);
      if (v) {
        usedVision = true;
        const re = scorePair(s.lost, s.found, v.visual_similarity);
        const extraPenalty = Math.min(v.conflicting.length * 0.08, 0.2);
        result = {
          ...re,
          score: Math.max(0, re.score - extraPenalty),
          breakdown: { ...re.breakdown, penalty: re.breakdown.penalty + extraPenalty },
          evidence: merge(re.evidence, v),
        };
      }
    }
    const state = stateFor(result);
    if (state && worthStoring(result, state)) outcomes.push({ lost: s.lost, found: s.found, result, state, usedVision });
  }
  return outcomes;
}

function merge(a: Evidence, b: Evidence): Evidence {
  const u = (x: string[], y: string[]) => [...new Set([...x, ...y])].slice(0, 8);
  return { supporting: u(a.supporting, b.supporting), conflicting: u(a.conflicting, b.conflicting), missing: u(a.missing, b.missing) };
}
