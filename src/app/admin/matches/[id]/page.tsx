import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/supabase";
import { eventsFor, getMatch } from "@/lib/queries";
import { pct } from "@/lib/format";
import { userName } from "@/lib/users";
import type { Claim } from "@/lib/types";
import { Activity } from "@/components/activity";
import { Breakdown, EvidenceList } from "@/components/breakdown";
import { Compare } from "@/components/compare";
import { DismissMatch } from "@/components/admin-actions";
import { Card, ClaimStatusPill, MATCH_STATE, MatchBadge, PageHeader, SectionTitle } from "@/components/ui";

export default async function AdminMatch({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const m = await getMatch(id);
  if (!m) notFound();
  const [{ data: claimRows }, events] = await Promise.all([
    db.from("claims").select("*").eq("found_id", m.found_id).order("created_at"),
    eventsFor({ match_id: id }),
  ]);
  const claims = (claimRows ?? []) as Claim[];

  return (
    <>
      <PageHeader
        back={{ href: "/admin/review", label: "Review" }}
        title="Match review"
        sub={MATCH_STATE[m.state].hint}
        action={<div className="flex items-center gap-3"><MatchBadge state={m.state} />{m.status === "pending" && <DismissMatch matchId={m.id} />}</div>}
      />
      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-8">
          <Compare lost={m.lost} found={m.found} />
          <section>
            <SectionTitle>Claims on this item</SectionTitle>
            {claims.length ? (
              <Card className="divide-y divide-zinc-100">
                {claims.map((c) => (
                  <Link key={c.id} href={`/admin/claims/${c.id}`} className="flex items-center justify-between px-4 py-3 text-sm hover:bg-zinc-50">
                    <span>{userName(c.claimant_id)}{c.match_id === m.id && <span className="ml-2 text-[12px] text-zinc-400">via this match</span>}</span>
                    <ClaimStatusPill status={c.status} />
                  </Link>
                ))}
              </Card>
            ) : (
              <p className="text-[13px] text-zinc-500">No claim yet. The owner has been notified and will be asked verification questions when they claim.</p>
            )}
          </section>
        </div>
        <aside className="space-y-6">
          <Card className="p-5">
            <div className="mb-4 flex items-baseline justify-between">
              <p className="text-[13px] font-medium">Ranking signal</p>
              <p className="font-mono text-2xl font-semibold tabular-nums">{pct(m.score)}</p>
            </div>
            <Breakdown b={m.breakdown} />
            <p className="mt-4 text-[11px] leading-relaxed text-zinc-400">Used to rank candidates. It is not a probability of ownership; verification decides that.</p>
          </Card>
          <Card className="p-5"><EvidenceList evidence={m.evidence} /></Card>
          <Card className="p-5"><p className="mb-3 text-[13px] font-medium">Log</p><Activity events={events} compact /></Card>
        </aside>
      </div>
    </>
  );
}
