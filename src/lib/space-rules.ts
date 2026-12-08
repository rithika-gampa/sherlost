/** Pure rules for spaces: no server imports, so scripts/seed.ts can use them too. */
import { dateTime } from "./format";
import type { Space } from "./types";

export const isLive = (s: Space, at = Date.now()) =>
  s.kind === "campus" || (!!s.starts_at && !!s.ends_at && +new Date(s.starts_at) - 2 * 36e5 <= at && at <= +new Date(s.ends_at));

export const hasEnded = (s: Space, at = Date.now()) => s.kind === "event" && !!s.ends_at && at > +new Date(s.ends_at);

/** For display: a campus is always live; an event is upcoming, live or ended by its own dates. */
export function spaceStatus(s: Space, at = Date.now()): "live" | "upcoming" | "ended" {
  if (s.kind === "campus") return "live";
  if (hasEnded(s, at)) return "ended";
  return s.starts_at && at < +new Date(s.starts_at) ? "upcoming" : "live";
}

/** "8 Dec, 10:00 am – 6:00 pm" (same day) or the full range. */
export function eventWhen(e: Pick<Space, "starts_at" | "ends_at">) {
  if (!e.starts_at || !e.ends_at) return "";
  const a = dateTime(e.starts_at), b = dateTime(e.ends_at);
  const sameDay = new Date(e.starts_at).toDateString() === new Date(e.ends_at).toDateString();
  return sameDay ? `${a} – ${b.split(", ").pop()}` : `${a} – ${b}`;
}

/** Score multiplier for a pair reported in different spaces (event ↔ campus). */
export const CROSS_SPACE_WEIGHT = 0.9;
export function crossSpaceOk(event: Space, otherOccurredAt: string) {
  // Campus reports only count for an event if they happened around it: on the way in, during, or just after.
  const t = +new Date(otherOccurredAt);
  return !!event.starts_at && !!event.ends_at && t >= +new Date(event.starts_at) - 3 * 36e5 && t <= +new Date(event.ends_at) + 24 * 36e5;
}
