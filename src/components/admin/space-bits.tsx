import { locationName } from "@/lib/campus";
import { eventWhen, spaceStatus } from "@/lib/space-rules";
import type { SpaceCounts } from "@/lib/spaces";
import type { Space } from "@/lib/types";
import { Pill, cx } from "@/components/ui";

export function StatusPill({ space }: { space: Space }) {
  const s = spaceStatus(space);
  return s === "live" ? <Pill tone="green" dot>Live</Pill> : s === "upcoming" ? <Pill tone="blue">Upcoming</Pill> : <Pill>Ended</Pill>;
}

export function KindPill({ space }: { space: Space }) {
  return <Pill>{space.kind === "campus" ? "Campus" : "Event"}</Pill>;
}

/** "Auditorium · 8 Dec, 10:00 am – 6:00 pm · in Main campus" */
export function spaceLine(space: Space, parentName?: string) {
  return [
    space.venue ? locationName(space.venue) : null,
    space.kind === "event" ? eventWhen(space) : null,
    parentName ? `in ${parentName}` : null,
  ].filter(Boolean).join(" · ");
}

const LABELS: [keyof SpaceCounts, string][] = [
  ["members", "Members"],
  ["lost", "Lost reports"],
  ["found", "Found reports"],
  ["returned", "Returned"],
];

/** Counts only. Never names, titles or photos. */
export function Counts({ counts, className }: { counts: SpaceCounts; className?: string }) {
  return (
    <dl className={cx("grid grid-cols-4 gap-3", className)}>
      {LABELS.map(([k, label]) => (
        <div key={k}>
          <dt className="text-[12px] text-zinc-500">{label}</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums tracking-tight">{counts[k]}</dd>
        </div>
      ))}
    </dl>
  );
}
