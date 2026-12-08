import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock } from "lucide-react";
import { db } from "@/lib/supabase";
import { eventsFor, getItem, matchesFor } from "@/lib/queries";
import { locationName } from "@/lib/campus";
import { dateTime, pct } from "@/lib/format";
import { userName } from "@/lib/users";
import type { Claim } from "@/lib/types";
import { Activity } from "@/components/activity";
import { Card, ClaimStatusPill, ItemPhoto, ItemStatusPill, MatchBadge, PageHeader, Pill, SectionTitle } from "@/components/ui";

export default async function AdminItem({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = await getItem(id);
  if (!item) notFound();
  const [matches, events, { data: claimRows }] = await Promise.all([
    matchesFor(item),
    eventsFor({ item_id: [id] }, 100),
    db.from("claims").select("*").eq("found_id", id),
  ]);
  const claims = (claimRows ?? []) as Claim[];
  const other = (m: (typeof matches)[number]) => (item.kind === "lost" ? m.found : m.lost);

  return (
    <>
      <PageHeader back={{ href: "/admin/items", label: "Items" }} title={item.title} sub={`${item.kind === "lost" ? "Lost" : "Found"} · reported by ${userName(item.reporter_id)}`} action={<ItemStatusPill status={item.status} kind={item.kind} />} />
      <div className="grid gap-8 lg:grid-cols-[320px_1fr]">
        <aside className="space-y-4">
          <ItemPhoto src={item.image_url} category={item.category} className="aspect-[4/3] rounded-xl border border-zinc-200" />
          <Card className="divide-y divide-zinc-100 text-[13px]">
            {[
              ["Category", item.category], ["Colour", item.color], ["Brand", item.brand], ["Location", locationName(item.location)],
              ["When", dateTime(item.occurred_at)], ...(item.kind === "found" ? [["Custody", item.custody]] : []),
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 px-4 py-2.5"><span className="text-zinc-500">{k}</span><span className="text-right">{v ?? "–"}</span></div>
            ))}
          </Card>
          {item.sensitive && <Pill tone="amber">Sensitive item: restricted handling</Pill>}
          <div className="rounded-xl bg-zinc-100/70 p-3">
            <p className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-zinc-500"><Lock className="size-3" /> Hidden details</p>
            <ul className="space-y-1 text-[13px]">{item.private_features.length ? item.private_features.map((f) => <li key={f}>{f}</li>) : <li className="text-zinc-400">None</li>}</ul>
          </div>
        </aside>
        <div className="min-w-0 space-y-8">
          <section>
            <SectionTitle>Matches</SectionTitle>
            <Card className="divide-y divide-zinc-100">
              {matches.length ? matches.map((m) => (
                <Link key={m.id} href={`/admin/matches/${m.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-zinc-50">
                  <ItemPhoto src={other(m).image_url} category={other(m).category} className="size-10 rounded-md" />
                  <span className="flex-1 text-sm">{other(m).title}<span className="ml-2 text-[12px] text-zinc-400">signal {pct(m.score)}</span></span>
                  <MatchBadge state={m.state} />
                </Link>
              )) : <p className="px-4 py-3 text-[13px] text-zinc-400">No matches</p>}
            </Card>
          </section>
          {item.kind === "found" && (
            <section>
              <SectionTitle>Claims</SectionTitle>
              <Card className="divide-y divide-zinc-100">
                {claims.length ? claims.map((c) => (
                  <Link key={c.id} href={`/admin/claims/${c.id}`} className="flex items-center justify-between px-4 py-3 text-sm hover:bg-zinc-50">
                    {userName(c.claimant_id)} <ClaimStatusPill status={c.status} />
                  </Link>
                )) : <p className="px-4 py-3 text-[13px] text-zinc-400">No claims</p>}
              </Card>
            </section>
          )}
          <section>
            <SectionTitle>History</SectionTitle>
            <Card className="p-5"><Activity events={events} /></Card>
          </section>
        </div>
      </div>
    </>
  );
}
