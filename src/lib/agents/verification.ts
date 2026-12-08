import "server-only";
import { z } from "zod";
import { askJson } from "../ai";
import { tokens } from "../scoring";
import { CAMPUS, distance } from "../campus";
import type { Evaluation, Item, LocationAnswer, Question, QuestionResult } from "../types";

/**
 * VERIFICATION AGENT (peer-to-peer)
 * 1. Location check (pure, no AI): did the claimant lose it near where the finder found it?
 * 2. Builds questions ONLY from facts the finder recorded that the claimant has never seen
 *    (private_features, brand). Questions never reveal those facts or where the item was found.
 * 3. Grades answers against those facts. The finder makes the final call on what passes.
 */

/** A picked place counts if it is within this many metres of where the item was found. */
export const LOCATION_RADIUS_M = 300;
/** "I'm not sure" fallback: the claimant must have last had it at most this long before it was found. */
export const LAST_SEEN_WINDOW_H = 72;
export const MAX_PLACES = 3;

export type LocationCheck = { ok: boolean; reason: string };

/** Pure: no DB, no AI. */
export function checkLocation(answer: LocationAnswer, found: Pick<Item, "location" | "occurred_at">): LocationCheck {
  if (answer.unsure) {
    const seen = answer.last_seen_at ? new Date(answer.last_seen_at).getTime() : NaN;
    const foundAt = new Date(found.occurred_at).getTime();
    if (isNaN(seen)) return { ok: false, reason: "No last-seen time given." };
    if (seen > foundAt) return { ok: false, reason: "Last seen after the item was already found." };
    if (foundAt - seen > LAST_SEEN_WINDOW_H * 3600_000) return { ok: false, reason: `Last seen more than ${LAST_SEEN_WINDOW_H} h before it was found.` };
    return { ok: true, reason: "Last-seen time fits." };
  }
  const near = answer.places.slice(0, MAX_PLACES).some((p) => distance(p, found.location) <= LOCATION_RADIUS_M);
  return near ? { ok: true, reason: "A picked place is close to where it was found." } : { ok: false, reason: "None of the picked places is near where it was found." };
}

// ---------- Questions ----------

const QuestionsSchema = z.object({
  questions: z.array(z.object({ question: z.string(), expected: z.string() })).min(1).max(5),
});

/** Words that would give away where the item was found. */
const PLACE_WORDS = new Set(
  CAMPUS.flatMap((l) => [l.key, ...l.name.toLowerCase().split(/\s+/)]).filter((w) => w.length > 2 && !["main", "block", "complex", "lot"].includes(w))
);
const mentionsPlace = (s: string) => s.toLowerCase().split(/[^a-z0-9-]+/).some((w) => PLACE_WORDS.has(w)) || /\b(found|left|lost) (at|in|near)\b/i.test(s);

/** Facts only the finder knows. Colour and title are shown to the owner, so they never count. */
function hiddenFacts(found: Item): string[] {
  const facts = found.private_features.filter((f) => f.trim() && !mentionsPlace(f));
  if (found.brand) facts.push(`Brand: ${found.brand}`);
  return facts;
}

const GENERIC = [
  "Describe something about it that only its owner would know (marks, contents, accessories).",
  "Is there anything inside it, attached to it, or written on it? Describe it.",
  "Describe any wear, damage or personal touches on it.",
];

export async function generateQuestions(found: Item, count = 2): Promise<Question[]> {
  const facts = hiddenFacts(found).slice(0, count);
  let list: { question: string; expected: string }[] = [];

  if (facts.length) {
    const prompt = `You are the Verification Agent of a campus lost-and-found app.
Someone says this found item is theirs: "${found.title}" (${found.category}).
Hidden facts recorded by the finder (the claimant has NOT seen these): ${JSON.stringify(facts)}

Write exactly ${facts.length} open question(s), one per hidden fact. Rules:
- Never reveal or hint at the answer (ask "Are there any stickers? Describe them", not "What colour is the green sticker?").
- Never mention where or when it was found, or any place on campus.
- No yes/no questions. Plain, friendly language.
- expected: the hidden fact the answer must match, copied from the list.
Return JSON: { "questions": [ { "question": string, "expected": string } ] }`;
    const ai = await askJson(prompt, QuestionsSchema);
    const safe = ai?.questions.filter((q) => facts.includes(q.expected) && !mentionsPlace(q.question) && !leaks(q.question, q.expected));
    list = safe && safe.length === facts.length ? safe : facts.map((f) => ({ question: templateQuestion(f), expected: f }));
  }

  for (const g of GENERIC) {
    if (list.length >= count) break;
    list.push({ question: g, expected: "" });
  }
  return list.slice(0, count).map((q, i) => ({ id: `q${i + 1}`, ...q }));
}

/** True if the question contains a distinctive word of the fact it is testing. */
function leaks(question: string, fact: string): boolean {
  const q = new Set(tokens(question));
  return tokens(fact.replace(/^brand:/i, "")).some((w) => w.length > 3 && q.has(w) && !["sticker", "stickers", "brand", "case", "cover", "strap"].includes(w));
}

function templateQuestion(fact: string): string {
  const f = fact.toLowerCase();
  if (f.startsWith("brand")) return "What brand or model is it?";
  if (f.includes("sticker")) return "Does it have any stickers? Describe them and where they are.";
  if (f.includes("scratch") || f.includes("dent") || f.includes("crack")) return "Describe any damage or wear marks on it.";
  if (f.includes("keychain") || f.includes("charm") || f.includes("strap")) return "Is anything attached to it? Describe it.";
  if (f.includes("name") || f.includes("initial") || f.includes("engrav")) return "Is anything written or engraved on it?";
  if (f.includes("wallpaper") || f.includes("case") || f.includes("cover")) return "Describe its case, cover or lock screen.";
  if (f.includes("inside") || f.includes("contain") || f.includes("card")) return "What was inside it?";
  return "Describe a distinguishing detail of this item that only the owner would know.";
}

// ---------- Grading ----------

const EvalSchema = z.object({
  results: z.array(z.object({ id: z.string(), verdict: z.enum(["match", "partial", "mismatch"]), note: z.string() })),
  summary: z.string(),
});

export async function evaluateAnswers(questions: Question[], answers: { id: string; answer: string }[]): Promise<Evaluation> {
  const pairs = questions.map((q) => ({ id: q.id, question: q.question, expected: q.expected, answer: answers.find((a) => a.id === q.id)?.answer ?? "" }));
  const prompt = `You are the Verification Agent. Grade each claimant answer against the hidden expected fact.
${JSON.stringify(pairs)}
verdict: "match" if the answer independently states the key detail (paraphrase is fine), "partial" if vague or
partly right, or if expected is empty (nothing on record), "mismatch" if wrong, contradictory or empty. note: one short sentence for the finder.
Be strict: guessing a generic trait ("it has stickers") without the specific detail is "partial".
Return JSON: { "results": [ { "id", "verdict", "note" } ], "summary": string }`;

  const ai = await askJson(prompt, EvalSchema);
  const aiOk = ai && pairs.every((p) => ai.results.some((r) => r.id === p.id));
  const results: QuestionResult[] = aiOk ? pairs.map((p) => ai.results.find((r) => r.id === p.id)!) : pairs.map(ruleGrade);
  const n = { match: 0, partial: 0, mismatch: 0 };
  results.forEach((r) => n[r.verdict]++);
  const recommendation = n.mismatch > 0 ? "reject" : n.partial > 0 || pairs.some((p) => !p.expected) ? "review" : "approve";
  const summary = (aiOk && ai.summary) || `${n.match} of ${results.length} answers match the hidden details${n.mismatch ? `, ${n.mismatch} contradict them` : ""}.`;
  return { results, recommendation, summary };
}

function ruleGrade(p: { id: string; expected: string; answer: string }): QuestionResult {
  if (!p.answer.trim()) return { id: p.id, verdict: "mismatch", note: "No answer given." };
  if (!p.expected) return { id: p.id, verdict: "partial", note: "Nothing on record to compare with: judge it yourself." };
  const exp = new Set(tokens(p.expected.replace(/^brand:/i, "")));
  const ans = tokens(p.answer);
  const hit = ans.filter((w) => exp.has(w)).length / Math.max(1, exp.size);
  if (hit >= 0.5) return { id: p.id, verdict: "match", note: "Matches the detail you recorded." };
  if (hit > 0) return { id: p.id, verdict: "partial", note: "Only partly matches the detail you recorded." };
  return { id: p.id, verdict: "mismatch", note: "Doesn't match the detail you recorded." };
}

/** Did the answers pass? Stricter when the claimant couldn't say where they lost it. */
export function answersPass(e: Evaluation, unsure: boolean): boolean {
  const mismatches = e.results.filter((r) => r.verdict === "mismatch").length;
  const matches = e.results.filter((r) => r.verdict === "match").length;
  return mismatches === 0 && (!unsure || matches >= 2);
}
