import { Check } from "lucide-react";
import { cx } from "./ui";

/**
 * Parcel-style progress.
 * - `done`: how many steps are complete. The next step is shown as waiting (dashed), never as reached.
 *   Use this when the next step depends on someone else (e.g. "Match found").
 * - `current`: index of the step the user is on now; it is highlighted as active. Use this when it's the user's turn.
 */
export function Tracker({ steps, done, current }: { steps: string[]; done?: number; current?: number }) {
  const complete = done ?? current ?? 0;
  const active = done === undefined ? current : undefined;
  return (
    <ol className="flex items-start">
      {steps.map((s, i) => {
        const isDone = i < complete, isActive = i === active, isNext = !isActive && i === complete;
        return (
          <li key={s} className="relative flex flex-1 flex-col items-center text-center">
            {i > 0 && <span className={cx("absolute right-1/2 top-[11px] h-0.5 w-full -translate-x-3", isDone || isActive ? "bg-ink" : "bg-ink/20")} />}
            <span
              className={cx(
                "relative z-10 flex size-6 items-center justify-center border-2 font-mono text-[11px]",
                isDone ? "border-ink bg-ink text-white" : isActive ? "border-ink bg-accent text-ink" : isNext ? "border-dashed border-ink bg-white text-ink" : "border-ink/25 bg-white text-muted"
              )}
            >
              {isDone ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <span className={cx("mt-2 px-0.5 text-[12px] leading-tight", isActive || isDone ? "font-bold text-ink" : isNext ? "text-ink" : "text-muted")}>{s}</span>
          </li>
        );
      })}
    </ol>
  );
}
