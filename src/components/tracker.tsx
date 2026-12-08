import { Check } from "lucide-react";
import { cx } from "./ui";

/** Parcel-style progress. Everyone already knows how to read this. */
export function Tracker({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex items-start">
      {steps.map((s, i) => {
        const done = i < current, active = i === current;
        return (
          <li key={s} className="relative flex flex-1 flex-col items-center text-center">
            {i > 0 && <span className={cx("absolute right-1/2 top-[11px] h-0.5 w-full -translate-x-3", i <= current ? "bg-zinc-900" : "bg-zinc-200")} />}
            <span
              className={cx(
                "relative z-10 flex size-6 items-center justify-center rounded-full border-2 bg-white text-[11px] font-semibold",
                done ? "border-zinc-900 bg-zinc-900 text-white" : active ? "border-zinc-900 text-zinc-900" : "border-zinc-200 text-zinc-300"
              )}
            >
              {done ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <span className={cx("mt-2 px-1 text-[12px] leading-tight", active ? "font-medium text-zinc-900" : done ? "text-zinc-700" : "text-zinc-400")}>{s}</span>
          </li>
        );
      })}
    </ol>
  );
}
