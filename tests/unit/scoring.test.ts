import { test } from "node:test";
import assert from "node:assert/strict";
import { scorePair, stateFor, worthStoring, tokens } from "../../src/lib/scoring";
import { item, hoursAgo } from "./fixtures";

const lostBottle = item({
  kind: "lost",
  private_features: ["Green leaf sticker near the base", "Small dent on the lid"],
  occurred_at: hoursAgo(3),
});

test("same object with a matching unique mark is a strong match", () => {
  const found = item({
    kind: "found",
    description: "Black Milton bottle left near the library printers",
    private_features: ["Green leaf sticker near the base", "Dent on the lid"],
    occurred_at: hoursAgo(2),
  });
  const r = scorePair(lostBottle, found);
  assert.equal(stateFor(r), "strong");
  assert.ok(r.score >= 0.72, `score ${r.score}`);
  assert.ok(r.evidence.supporting.some((s) => s.startsWith("Unique sticker")));
  assert.equal(r.evidence.conflicting.length, 0);
});

test("a look-alike found BEFORE the item was lost is ruled out (hard conflict)", () => {
  const found = item({ kind: "found", brand: null, location: "canteen", occurred_at: hoursAgo(22) });
  const r = scorePair(lostBottle, found);
  assert.equal(r.hardConflict, true);
  assert.equal(stateFor(r), "rejected");
  assert.ok(r.evidence.conflicting.some((c) => c.includes("BEFORE")));
  assert.ok(worthStoring(r, "rejected"), "ruled-out look-alikes are kept to show the reasoning");
});

test("different category is never a match", () => {
  const found = item({ kind: "found", category: "Electronics", occurred_at: hoursAgo(1) });
  const r = scorePair(lostBottle, found);
  assert.equal(r.hardConflict, true);
  assert.equal(stateFor(r), "rejected");
});

test("conflicting colour and brand lower the score and block 'strong'", () => {
  const found = item({ kind: "found", color: "Blue", brand: "Cello", occurred_at: hoursAgo(1) });
  const r = scorePair(lostBottle, found);
  assert.notEqual(stateFor(r), "strong");
  assert.ok(r.evidence.conflicting.some((c) => c.startsWith("Colour differs")));
  assert.ok(r.evidence.conflicting.some((c) => c.startsWith("Brand differs")));
  assert.ok(r.score < r.baseScore);
});

test("looking alike without any confirmed unique mark is not 'strong'", () => {
  const found = item({ kind: "found", private_features: [], occurred_at: hoursAgo(1) });
  const r = scorePair(item({ kind: "lost", private_features: [] }), found);
  assert.notEqual(stateFor(r), "strong");
});

test("a mismatching mark of the same kind is a conflict", () => {
  const found = item({ kind: "found", private_features: ["Red star sticker near the base"], occurred_at: hoursAgo(1) });
  const r = scorePair(lostBottle, found);
  assert.ok(r.evidence.conflicting.some((c) => c.toLowerCase().includes("sticker differs")));
});

test("a visual signal is used when provided", () => {
  const found = item({ kind: "found", private_features: ["Green leaf sticker near the base"], occurred_at: hoursAgo(1) });
  const low = scorePair(lostBottle, found, 0);
  const high = scorePair(lostBottle, found, 1);
  assert.ok(high.score > low.score);
  assert.equal(high.breakdown.visual, 1);
});

test("scores always stay within 0..1", () => {
  const found = item({ kind: "found", category: "Keys", color: "Pink", brand: "X", occurred_at: hoursAgo(500) });
  const r = scorePair(lostBottle, found);
  assert.ok(r.score >= 0 && r.score <= 1);
});

test("tokens drops stop words and plural endings", () => {
  assert.deepEqual(tokens("The black bottles in my bag"), ["black", "bottl", "bag"]);
});
