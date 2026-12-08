/** Pure rules for spaces: no server imports, so scripts/seed.ts can use them too. */
import type { Space } from "./types";

export const isLive = (s: Space, at = Date.now()) =>
  s.kind === "campus" || (!!s.starts_at && !!s.ends_at && +new Date(s.starts_at) - 2 * 36e5 <= at && at <= +new Date(s.ends_at));

export const hasEnded = (s: Space, at = Date.now()) => s.kind === "event" && !!s.ends_at && at > +new Date(s.ends_at);

/** Score multiplier for a pair reported in different spaces (event ↔ campus). */
export const CROSS_SPACE_WEIGHT = 0.9;
export function crossSpaceOk(event: Space, otherOccurredAt: string) {
  // Campus reports only count for an event if they happened around it: on the way in, during, or just after.
  const t = +new Date(otherOccurredAt);
  return !!event.starts_at && !!event.ends_at && t >= +new Date(event.starts_at) - 3 * 36e5 && t <= +new Date(event.ends_at) + 24 * 36e5;
}
