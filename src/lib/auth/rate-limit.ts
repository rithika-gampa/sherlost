import "server-only";

/**
 * Tiny in-memory limiter for failed sign-ins: `max` failures per key per window.
 * Per server instance only (fine for a demo; use a shared store for real scale).
 */
const WINDOW_MS = 10 * 60 * 1000;
const MAX = 5;

const g = globalThis as unknown as { __lfFails?: Map<string, number[]> };
const fails: Map<string, number[]> = (g.__lfFails ??= new Map());

function recent(key: string) {
  const cutoff = Date.now() - WINDOW_MS;
  const list = (fails.get(key) ?? []).filter((t) => t > cutoff);
  if (list.length) fails.set(key, list);
  else fails.delete(key);
  return list;
}

export const isLimited = (key: string) => recent(key).length >= MAX;

export function recordFailure(key: string) {
  fails.set(key, [...recent(key), Date.now()]);
}

export const clearFailures = (key: string) => void fails.delete(key);
