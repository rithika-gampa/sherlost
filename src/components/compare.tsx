import { Lock } from "lucide-react";
import { locationName } from "@/lib/campus";
import { dateTime } from "@/lib/format";
import { userName } from "@/lib/users";
import type { Item } from "@/lib/types";
import { Card, ItemPhoto, cx } from "./ui";

const norm = (s: string | null) => (s ?? "").trim().toLowerCase();

/** Admin side-by-side: full detail, including hidden features, with differences highlighted. */
export function Compare({ lost, found }: { lost: Item; found: Item }) {
  const rows: [string, (i: Item) => string | null, boolean?][] = [
    ["Category", (i) => i.category, true],
    ["Colour", (i) => i.color, true],
    ["Brand", (i) => i.brand, true],
    ["Material", (i) => i.material, true],
    ["Where", (i) => locationName(i.location)],
    ["When", (i) => dateTime(i.occurred_at)],
    ["Reported by", (i) => userName(i.reporter_id)],
  ];
  return (
    <Card className="overflow-hidden">
      <div className="grid grid-cols-2 divide-x divide-zinc-100">
        {[lost, found].map((i) => (
          <div key={i.id}>
            <ItemPhoto src={i.image_url} category={i.category} className="aspect-[4/3]" />
            <div className="p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">{i.kind === "lost" ? "Lost report" : "Found item"}</p>
              <p className="mt-0.5 font-medium">{i.title}</p>
              {i.description && <p className="mt-1 text-[13px] text-zinc-500">{i.description}</p>}
            </div>
          </div>
        ))}
      </div>
      <div className="divide-y divide-zinc-100 border-t border-zinc-100 text-[13px]">
        {rows.map(([label, get, compare]) => {
          const a = get(lost), b = get(found);
          const differ = compare && a && b && norm(a) !== norm(b);
          return (
            <div key={label} className={cx("grid grid-cols-[96px_1fr_1fr] gap-4 px-4 py-2.5", differ && "bg-rose-50/60")}>
              <span className="text-zinc-500">{label}</span>
              <span className={cx(differ && "text-rose-700")}>{a ?? <span className="text-zinc-300">–</span>}</span>
              <span className={cx(differ && "text-rose-700")}>{b ?? <span className="text-zinc-300">–</span>}</span>
            </div>
          );
        })}
        <div className="grid grid-cols-[96px_1fr_1fr] gap-4 px-4 py-3">
          <span className="flex items-start gap-1 text-zinc-500"><Lock className="mt-0.5 size-3" /> Hidden details</span>
          {[lost, found].map((i) => (
            <ul key={i.id} className="space-y-1">
              {[...i.private_features, ...i.public_features].map((f) => <li key={f}>{f}</li>)}
              {!i.private_features.length && !i.public_features.length && <li className="text-zinc-300">None recorded</li>}
            </ul>
          ))}
        </div>
      </div>
    </Card>
  );
}
