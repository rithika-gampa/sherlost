import Link from "next/link";
import { Search } from "lucide-react";
import { db } from "@/lib/supabase";
import { locationName } from "@/lib/campus";
import { timeAgo } from "@/lib/format";
import type { Item } from "@/lib/types";
import { Card, Empty, ItemPhoto, ItemStatusPill, PageHeader, Pill, cx } from "@/components/ui";

const STATUSES = ["open", "matched", "claimed", "recovered"] as const;

export default async function AdminItems({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string; status?: string }> }) {
  const sp = await searchParams;
  let query = db.from("items").select("*").order("created_at", { ascending: false }).limit(200);
  if (sp.kind) query = query.eq("kind", sp.kind);
  if (sp.status) query = query.eq("status", sp.status);
  if (sp.q) query = query.or(`title.ilike.%${sp.q.replace(/[,()%]/g, "")}%,description.ilike.%${sp.q.replace(/[,()%]/g, "")}%`);
  const { data } = await query;
  const items = (data ?? []) as Item[];

  const link = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/admin/items?${p}`;
  };
  const chip = (label: string, href: string, active: boolean) => (
    <Link key={label} href={href} className={cx("rounded-full border px-3 py-1 text-[13px]", active ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300")}>
      {label}
    </Link>
  );

  return (
    <>
      <PageHeader title="Items" sub={`${items.length} reports`} />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <form className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
          <input name="q" defaultValue={sp.q} placeholder="Search items" className="field w-64 pl-9" />
          {sp.kind && <input type="hidden" name="kind" value={sp.kind} />}
          {sp.status && <input type="hidden" name="status" value={sp.status} />}
        </form>
        <div className="flex gap-1.5">
          {chip("All", link({ kind: undefined }), !sp.kind)}
          {chip("Lost", link({ kind: "lost" }), sp.kind === "lost")}
          {chip("Found", link({ kind: "found" }), sp.kind === "found")}
        </div>
        <div className="flex gap-1.5">
          {chip("Any status", link({ status: undefined }), !sp.status)}
          {STATUSES.map((s) => chip(s[0].toUpperCase() + s.slice(1), link({ status: s }), sp.status === s))}
        </div>
      </div>
      {items.length ? (
        <Card className="overflow-hidden">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-zinc-100 text-[12px] text-zinc-500">
              <tr><th className="px-4 py-2.5 font-medium">Item</th><th className="font-medium">Type</th><th className="hidden font-medium md:table-cell">Location</th><th className="hidden font-medium md:table-cell">When</th><th className="px-4 font-medium">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {items.map((i) => (
                <tr key={i.id} className="hover:bg-zinc-50">
                  <td className="px-4 py-2.5">
                    <Link href={`/admin/items/${i.id}`} className="flex items-center gap-3">
                      <ItemPhoto src={i.image_url} category={i.category} className="size-9 shrink-0 rounded-md" />
                      <span className="font-medium">{i.title}</span>
                      {i.sensitive && <Pill tone="amber">Sensitive</Pill>}
                    </Link>
                  </td>
                  <td className="capitalize text-zinc-600">{i.kind}</td>
                  <td className="hidden text-zinc-600 md:table-cell">{locationName(i.location)}</td>
                  <td className="hidden text-zinc-500 md:table-cell">{timeAgo(i.occurred_at)}</td>
                  <td className="px-4"><ItemStatusPill status={i.status} kind={i.kind} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : <Empty title="No items match these filters" />}
    </>
  );
}
