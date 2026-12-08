import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { db } from "@/lib/supabase";
import { locationName } from "@/lib/campus";
import type { AgentEvent, Item } from "@/lib/types";
import { Activity } from "@/components/activity";
import { Card, PageHeader, SectionTitle, cx } from "@/components/ui";
import { ReviewQueue } from "./review/queue";

export default async function AdminOverview() {
  const [{ data: itemRows }, { data: matchRows }, { data: claimRows }, { data: eventRows }] = await Promise.all([
    db.from("items").select("id, kind, status, category, location, created_at, occurred_at"),
    db.from("matches").select("id, state, status"),
    db.from("claims").select("id, status"),
    db.from("agent_events").select("*").order("created_at", { ascending: false }).limit(8),
  ]);
  const items = (itemRows ?? []) as Pick<Item, "id" | "kind" | "status" | "category" | "location" | "created_at" | "occurred_at">[];
  const matches = matchRows ?? [];
  const claims = claimRows ?? [];

  const lost = items.filter((i) => i.kind === "lost");
  const found = items.filter((i) => i.kind === "found");
  const recovered = lost.filter((i) => i.status === "recovered").length;
  const stats = [
    { label: "Lost reports", value: lost.length },
    { label: "Found items", value: found.length },
    { label: "Matches to review", value: matches.filter((m) => m.status === "pending" && (m.state === "strong" || m.state === "possible")).length, href: "/admin/review" },
    { label: "Pending claims", value: claims.filter((c) => c.status === "review" || c.status === "escalated").length, href: "/admin/review", alert: claims.some((c) => c.status === "escalated") },
    { label: "Recovered", value: recovered },
    { label: "Unresolved", value: items.filter((i) => i.status === "open" || i.status === "matched").length },
  ];

  const byCategory = countBy(lost, (i) => i.category).slice(0, 6);
  const byLocation = countBy(lost, (i) => locationName(i.location)).slice(0, 6);
  const rate = lost.length ? Math.round((recovered / lost.length) * 100) : 0;
  const trend = last14(items);

  return (
    <>
      <PageHeader title="Overview" sub="Campus lost & found at a glance" />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {stats.map((s) => {
          const body = (
            <Card className={cx("h-full p-4 transition", s.href && "hover:border-zinc-300")}>
              <p className="text-[12px] text-zinc-500">{s.label}</p>
              <p className="mt-2 flex items-center gap-2 text-2xl font-semibold tabular-nums tracking-tight">
                {s.value}
                {s.alert && <span className="size-2 rounded-full bg-rose-500" />}
              </p>
            </Card>
          );
          return s.href ? <Link key={s.label} href={s.href}>{body}</Link> : <div key={s.label}>{body}</div>;
        })}
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_340px]">
        <section className="min-w-0">
          <SectionTitle aside={<Link href="/admin/review" className="flex items-center gap-1 text-[13px] text-zinc-500 hover:text-zinc-900">All <ArrowRight className="size-3" /></Link>}>
            Needs attention
          </SectionTitle>
          <ReviewQueue limit={5} />
        </section>
        <section>
          <SectionTitle aside={<Link href="/admin/activity" className="text-[13px] text-zinc-500 hover:text-zinc-900">Full log</Link>}>Agent activity</SectionTitle>
          <Card className="p-4"><Activity events={(eventRows ?? []) as AgentEvent[]} compact /></Card>
        </section>
      </div>

      <section className="mt-12">
        <SectionTitle>Insights</SectionTitle>
        <div className="grid gap-3 lg:grid-cols-3">
          <Card className="p-5">
            <p className="text-[13px] font-medium">Recovery rate</p>
            <p className="mt-3 text-4xl font-semibold tracking-tight tabular-nums">{rate}%</p>
            <p className="mt-1 text-[12px] text-zinc-500">{recovered} of {lost.length} lost items returned</p>
            <div className="mt-6 flex h-16 items-end gap-1">
              {trend.map((d) => (
                <div key={d.day} className="flex flex-1 flex-col items-center gap-1" title={`${d.day}: ${d.n} reports`}>
                  <div className="w-full rounded-sm bg-zinc-900/80" style={{ height: `${(d.n / Math.max(1, ...trend.map((t) => t.n))) * 56 + 2}px` }} />
                </div>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-400">Reports per day, last 14 days</p>
          </Card>
          <Bars title="Most lost categories" rows={byCategory} />
          <Bars title="Where things get lost" rows={byLocation} />
        </div>
      </section>
    </>
  );
}

function Bars({ title, rows }: { title: string; rows: [string, number][] }) {
  const max = Math.max(1, ...rows.map(([, n]) => n));
  return (
    <Card className="p-5">
      <p className="mb-4 text-[13px] font-medium">{title}</p>
      <div className="space-y-2.5">
        {rows.map(([k, n]) => (
          <div key={k} className="grid grid-cols-[110px_1fr_24px] items-center gap-3 text-[13px]">
            <span className="truncate text-zinc-600">{k}</span>
            <div className="h-2 rounded-full bg-zinc-100"><div className="h-full rounded-full bg-zinc-800" style={{ width: `${(n / max) * 100}%` }} /></div>
            <span className="text-right tabular-nums text-zinc-500">{n}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function countBy<T>(rows: T[], key: (r: T) => string): [string, number][] {
  const m = new Map<string, number>();
  rows.forEach((r) => m.set(key(r), (m.get(key(r)) ?? 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

function last14(items: { occurred_at: string }[]) {
  return Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (13 - i));
    const next = d.getTime() + 864e5;
    return { day: d.toDateString(), n: items.filter((x) => { const t = new Date(x.occurred_at).getTime(); return t >= d.getTime() && t < next; }).length };
  });
}
