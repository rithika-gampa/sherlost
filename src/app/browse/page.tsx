import Link from "next/link";
import { db } from "@/lib/supabase";
import { currentUser } from "@/lib/session";
import { currentSpace } from "@/lib/spaces";
import { CATEGORIES, type Item } from "@/lib/types";
import { ItemCard } from "@/components/item-card";
import { Empty, PageHeader, cx } from "@/components/ui";

export default async function Browse({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { c } = await searchParams;
  const space = await currentSpace((await currentUser()).id);
  let q = db.from("items").select("*").eq("kind", "found").in("status", ["open", "matched"]).order("occurred_at", { ascending: false });
  if (space.kind === "event") q = q.eq("space_id", space.id); // the campus view includes every event
  if (c) q = q.eq("category", c);
  const { data } = await q;
  const items = (data ?? []) as Item[];

  return (
    <>
      <PageHeader title={space.kind === "event" ? `Found at ${space.name}` : "Found on campus"} sub="Items waiting for their owners. Photos are hidden: claim an item and we'll ask you a few questions only the owner could answer." />
      <div className="mb-6 flex flex-wrap gap-1.5">
        {["All", ...CATEGORIES].map((cat) => {
          const active = (cat === "All" && !c) || cat === c;
          return (
            <Link
              key={cat}
              href={cat === "All" ? "/browse" : `/browse?c=${encodeURIComponent(cat)}`}
              className={cx("rounded-full border px-3 py-1 text-[13px]", active ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300")}
            >
              {cat}
            </Link>
          );
        })}
      </div>
      {items.length ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {items.map((i) => <ItemCard key={i.id} item={i} href={`/found/${i.id}`} hidePhoto />)}
        </div>
      ) : (
        <Empty title="Nothing here right now" sub="Try another category, or report your lost item so we can alert you." />
      )}
    </>
  );
}
