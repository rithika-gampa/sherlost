export function timeAgo(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  const future = s < 0;
  const a = Math.abs(s);
  const v =
    a < 60 ? "just now" :
    a < 3600 ? `${Math.round(a / 60)} min` :
    a < 86400 ? `${Math.round(a / 3600)} h` :
    a < 86400 * 7 ? `${Math.round(a / 86400)} d` :
    new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  if (v === "just now" || a >= 86400 * 7) return v;
  return future ? `in ${v}` : `${v} ago`;
}

export function dateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export const pct = (n: number) => `${Math.round(n * 100)}`;
