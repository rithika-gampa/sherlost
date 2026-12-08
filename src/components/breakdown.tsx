import type { Evidence, ScoreBreakdown } from "@/lib/types";
import { CircleCheck, CircleDashed, CircleX } from "lucide-react";
import { ScoreBar } from "./ui";

export function Breakdown({ b }: { b: ScoreBreakdown }) {
  return (
    <div className="space-y-2">
      <ScoreBar label="Category" value={b.category} />
      <ScoreBar label="Colour" value={b.color} />
      <ScoreBar label="Brand" value={b.brand} />
      <ScoreBar label="Description" value={b.description} />
      <ScoreBar label="Unique marks" value={b.features} />
      <ScoreBar label="Photo" value={b.visual} />
      <ScoreBar label="Time" value={b.time} />
      <ScoreBar label="Location" value={b.location} />
      {b.penalty > 0 && (
        <div className="grid grid-cols-[88px_1fr_32px] items-center gap-3 text-[13px]">
          <span className="text-rose-600">Conflicts</span>
          <span className="text-[12px] text-rose-600/80">deducted from score</span>
          <span className="text-right font-mono text-xs tabular-nums text-rose-600">−{Math.round(b.penalty * 100)}</span>
        </div>
      )}
    </div>
  );
}

export function EvidenceList({ evidence, show = ["supporting", "conflicting", "missing"] }: { evidence: Evidence; show?: (keyof Evidence)[] }) {
  const groups = [
    { key: "supporting" as const, title: "What matches", icon: CircleCheck, color: "text-emerald-600" },
    { key: "conflicting" as const, title: "What conflicts", icon: CircleX, color: "text-rose-600" },
    { key: "missing" as const, title: "Still to confirm", icon: CircleDashed, color: "text-zinc-400" },
  ].filter((g) => show.includes(g.key) && evidence[g.key]?.length);
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <div key={g.key}>
          <p className="mb-1.5 text-[12px] font-medium text-zinc-500">{g.title}</p>
          <ul className="space-y-1.5">
            {evidence[g.key].map((e, i) => (
              <li key={i} className="flex gap-2 text-[13px] leading-snug text-zinc-700">
                <g.icon className={`mt-px size-4 shrink-0 ${g.color}`} />
                {e}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
