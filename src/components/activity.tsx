import { timeAgo } from "@/lib/format";
import type { AgentEvent } from "@/lib/types";
import { cx } from "./ui";

const AGENT: Record<AgentEvent["agent"], { label: string; color: string }> = {
  intake: { label: "Intake", color: "bg-sky-500" },
  matching: { label: "Matching", color: "bg-violet-500" },
  verification: { label: "Verification", color: "bg-amber-500" },
  admin: { label: "Admin", color: "bg-zinc-900" },
  system: { label: "System", color: "bg-zinc-400" },
};

/** The agents' decision log: shows the coordinated workflow, and doubles as the audit trail. */
export function Activity({ events, compact }: { events: AgentEvent[]; compact?: boolean }) {
  if (!events.length) return <p className="text-[13px] text-zinc-400">No activity yet.</p>;
  return (
    <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-px before:bg-zinc-200">
      {events.map((e) => (
        <li key={e.id} className="relative flex gap-3 pl-0">
          <span className={cx("relative z-10 mt-1.5 size-[11px] shrink-0 rounded-full ring-4 ring-white", AGENT[e.agent].color)} />
          <div className="min-w-0">
            <p className="text-[12px] text-zinc-500">
              <span className="font-medium text-zinc-900">{AGENT[e.agent].label} {e.agent === "admin" || e.agent === "system" ? "" : "Agent"}</span>
              <span className="mx-1.5 text-zinc-300">·</span>
              {timeAgo(e.created_at)}
            </p>
            <p className={cx("mt-0.5 text-[13px] leading-relaxed text-zinc-700", compact && "line-clamp-2")}>{e.message}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
