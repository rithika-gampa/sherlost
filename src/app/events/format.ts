import { dateTime } from "@/lib/format";
import type { Space } from "@/lib/types";

export function eventWhen(e: Pick<Space, "starts_at" | "ends_at">) {
  if (!e.starts_at || !e.ends_at) return "";
  const a = dateTime(e.starts_at), b = dateTime(e.ends_at);
  const sameDay = new Date(e.starts_at).toDateString() === new Date(e.ends_at).toDateString();
  return sameDay ? `${a} – ${b.split(", ").pop()}` : `${a} – ${b}`;
}
