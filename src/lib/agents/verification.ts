import "server-only";
import { z } from "zod";
import { askJson } from "../ai";
import { tokens } from "../scoring";
import type { Evaluation, Item, Question, QuestionResult } from "../types";

/**
 * VERIFICATION AGENT
 * 1. Builds questions ONLY from facts recorded on the found item that are hidden from the
 *    public listing (private_features, brand), so a claimant must know them independently.
 * 2. Grades answers against those facts and recommends approve / review / reject.
 * It never approves on its own: an administrator makes the final decision.
 */

const QuestionsSchema = z.object({
  questions: z.array(z.object({ question: z.string(), expected: z.string() })).min(1).max(3),
});

function hiddenFacts(found: Item): string[] {
  const facts = [...found.private_features];
  if (found.brand) facts.push(`Brand: ${found.brand}`);
  if (found.color && facts.length < 2) facts.push(`Colour: ${found.color}`);
  return facts;
}

export async function generateQuestions(found: Item): Promise<Question[]> {
  const facts = hiddenFacts(found);
  if (!facts.length) {
    return [{ id: "q1", question: "Describe something about this item that only its owner would know (marks, contents, accessories).", expected: "" }];
  }
  const prompt = `You are the Verification Agent of a campus lost-and-found system.
Someone claims this found item: "${found.title}" (${found.category}).
Hidden facts recorded by the finder (the claimant has NOT seen these): ${JSON.stringify(facts)}

Write 2-3 open questions, each testing ONE hidden fact. Rules:
- Never reveal or hint at the answer (ask "Are there any stickers? Describe them" not "What colour is the green sticker?").
- No yes/no questions. Plain, friendly language.
- expected: the hidden fact the answer must match, copied from the list.
Return JSON: { "questions": [ { "question": string, "expected": string } ] }`;

  const ai = await askJson(prompt, QuestionsSchema);
  const list = ai?.questions ?? facts.slice(0, 3).map((f) => ({ question: templateQuestion(f), expected: f }));
  return list.map((q, i) => ({ id: `q${i + 1}`, ...q }));
}

function templateQuestion(fact: string): string {
  const f = fact.toLowerCase();
  if (f.startsWith("brand")) return "What brand or model is it?";
  if (f.startsWith("colour")) return "What colour is it?";
  if (f.includes("sticker")) return "Does it have any stickers? Describe them and where they are.";
  if (f.includes("scratch") || f.includes("dent") || f.includes("crack")) return "Describe any damage or wear marks on it.";
  if (f.includes("keychain") || f.includes("charm") || f.includes("strap")) return "Is anything attached to it? Describe it.";
  if (f.includes("name") || f.includes("initial") || f.includes("engrav")) return "Is anything written or engraved on it?";
  if (f.includes("wallpaper") || f.includes("case") || f.includes("cover")) return "Describe its case, cover or lock-screen.";
  return "Describe a distinguishing detail of this item that isn't visible in the listing.";
}

const EvalSchema = z.object({
  results: z.array(z.object({ id: z.string(), verdict: z.enum(["match", "partial", "mismatch"]), note: z.string() })),
  summary: z.string(),
});

export async function evaluateAnswers(questions: Question[], answers: { id: string; answer: string }[]): Promise<Evaluation> {
  const pairs = questions.map((q) => ({ id: q.id, question: q.question, expected: q.expected, answer: answers.find((a) => a.id === q.id)?.answer ?? "" }));
  const prompt = `You are the Verification Agent. Grade each claimant answer against the hidden expected fact.
${JSON.stringify(pairs)}
verdict: "match" if the answer independently states the key detail (paraphrase is fine), "partial" if vague or
partly right, "mismatch" if wrong, contradictory or empty. note: one short sentence for the administrator.
Be strict: guessing a generic trait ("it has stickers") without the specific detail is "partial".
Return JSON: { "results": [ { "id", "verdict", "note" } ], "summary": string }`;

  const ai = await askJson(prompt, EvalSchema);
  const results: QuestionResult[] = ai?.results ?? pairs.map(ruleGrade);
  const n = { match: 0, partial: 0, mismatch: 0 };
  results.forEach((r) => n[r.verdict]++);
  const recommendation = n.mismatch > 0 ? "reject" : n.partial > 0 || pairs.some((p) => !p.expected) ? "review" : "approve";
  const summary = ai?.summary ?? `${n.match} of ${results.length} answers match the hidden details${n.mismatch ? `, ${n.mismatch} contradict them` : ""}.`;
  return { results, recommendation, summary };
}

function ruleGrade(p: { id: string; expected: string; answer: string }): QuestionResult {
  if (!p.answer.trim()) return { id: p.id, verdict: "mismatch", note: "No answer given." };
  if (!p.expected) return { id: p.id, verdict: "partial", note: "No hidden fact on record: needs manual review." };
  const exp = new Set(tokens(p.expected.replace(/^(brand|colour):/i, "")));
  const ans = tokens(p.answer);
  const hit = ans.filter((w) => exp.has(w)).length / Math.max(1, exp.size);
  if (hit >= 0.5) return { id: p.id, verdict: "match", note: `Answer matches the recorded detail.` };
  if (hit > 0) return { id: p.id, verdict: "partial", note: `Answer only partly matches the recorded detail.` };
  return { id: p.id, verdict: "mismatch", note: `Answer does not match the recorded detail.` };
}
