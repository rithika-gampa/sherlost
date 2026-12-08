import { test } from "node:test";
import assert from "node:assert/strict";
import { distance, walkMinutes, locationName } from "../../src/lib/campus";
import { isLive, hasEnded, crossSpaceOk, CROSS_SPACE_WEIGHT } from "../../src/lib/space-rules";
import type { Space } from "../../src/lib/types";

const H = 36e5;
const at = (h: number) => new Date(Date.now() + h * H).toISOString();
function event(over: Partial<Space> = {}): Space {
  return {
    id: "hackfest", name: "HackFest", kind: "event", parent_id: "campus", venue: "auditorium", custody: null,
    starts_at: at(-8), ends_at: at(16), join_code: "HACK26", created_by: null, created_at: at(-24), ...over,
  };
}

test("distance is symmetric, zero for the same place, and has a fallback", () => {
  assert.equal(distance("library", "library"), 0);
  assert.equal(distance("library", "canteen"), distance("canteen", "library"));
  assert.equal(distance("library", "nowhere"), 400);
  assert.ok(walkMinutes("library", "library") >= 1);
});

test("locationName falls back to the key", () => {
  assert.equal(locationName("library"), "Central Library");
  assert.equal(locationName("mystery-room"), "mystery-room");
});

test("event live window: starts 2 h early, ends at ends_at", () => {
  assert.equal(isLive(event()), true);
  assert.equal(isLive(event({ starts_at: at(1), ends_at: at(5) })), true, "within 2 h of starting");
  assert.equal(isLive(event({ starts_at: at(3), ends_at: at(5) })), false);
  assert.equal(isLive(event({ starts_at: at(-10), ends_at: at(-1) })), false);
  assert.equal(isLive({ ...event(), kind: "campus", starts_at: null, ends_at: null }), true, "a campus is always live");
});

test("hasEnded only for events past their end", () => {
  assert.equal(hasEnded(event({ ends_at: at(-1) })), true);
  assert.equal(hasEnded(event()), false);
  assert.equal(hasEnded({ ...event({ ends_at: at(-1) }), kind: "campus" }), false);
});

test("campus reports only count for an event around its time", () => {
  const e = event({ starts_at: at(-8), ends_at: at(-2) });
  assert.equal(crossSpaceOk(e, at(-10)), true, "on the way in (within 3 h before)");
  assert.equal(crossSpaceOk(e, at(-12)), false, "too early");
  assert.equal(crossSpaceOk(e, at(-1)), true, "just after");
  assert.equal(crossSpaceOk(event({ starts_at: null }), at(0)), false, "no window, no cross matching");
  assert.ok(CROSS_SPACE_WEIGHT > 0 && CROSS_SPACE_WEIGHT < 1);
});
