import { test } from "node:test";
import assert from "node:assert/strict";
import { pct, timeAgo } from "../../src/lib/format";

test("pct rounds to a whole percent", () => {
  assert.equal(pct(0.724), "72");
  assert.equal(pct(1), "100");
});

test("timeAgo covers past, future and just now", () => {
  const ago = (s: number) => new Date(Date.now() - s * 1000).toISOString();
  assert.equal(timeAgo(ago(10)), "just now");
  assert.equal(timeAgo(ago(5 * 60)), "5 min ago");
  assert.equal(timeAgo(ago(3 * 3600)), "3 h ago");
  assert.equal(timeAgo(ago(-2 * 3600)), "in 2 h");
});
