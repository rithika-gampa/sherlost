import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Lock, MapPin, Clock, Package, ShieldX } from "lucide-react";
import { db } from "@/lib/supabase";
import { requireUser } from "@/lib/session";
import { eventsFor, getItem, matchesFor, type MatchWithItems } from "@/lib/queries";
import { locationName, walkMinutes } from "@/lib/campus";
import { dateTime, pct, timeAgo } from "@/lib/format";
import type { Claim, Item } from "@/lib/types";
import { Activity } from "@/components/activity";
import { Breakdown, EvidenceList } from "@/components/breakdown";
import { ClaimButton } from "@/components/claim-form";
import { Tracker } from "@/components/tracker";
import { ButtonLink, Card, ClaimStatusPill, Empty, ItemPhoto, ItemStatusPill, MATCH_STATE, MatchBadge, PageHeader, Pill, SectionTitle } from "@/components/ui";

export default async function MyItem({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  const [{ id }, { new: isNew }] = await Promise.all([params, searchParams]);
  const [item, user] = await Promise.all([getItem(id), requireUser()]);
  if (!item) notFound();
  if (item.reporter_id !== user.id) {
    if (user.role === "admin") redirect(`/admin/items/${id}`);
    redirect(item.kind === "found" ? `/found/${id}` : "/");
  }

  const [matches, events, { data: claimRows }] = await Promise.all([
    matchesFor(item),
    eventsFor({ item_id: [id] }),
    db.from("claims").select("*").eq("claimant_id", user.id),
  ]);
  const claims = (claimRows ?? []) as Claim[];
  const live = matches.filter((m) => m.state !== "rejected" && m.status !== "rejected");
  const ruledOut = matches.filter((m) => m.state === "rejected");

  return (
    <>
      <PageHeader
        back={{ href: "/my", label: "My reports" }}
        title={item.title}
        sub={`${item.kind === "lost" ? "Reported lost" : "Turned in"} ${timeAgo(item.created_at)}`}
        action={<ItemStatusPill status={item.status} kind={item.kind} />}
      />

      {isNew && (
        <Card className="rise mb-8 border-emerald-200 bg-emerald-50/50 p-4 text-sm text-emerald-900">
          {item.kind === "lost"
            ? live.length
              ? `Report saved. We already found ${live.length} possible match${live.length > 1 ? "es" : ""}. Check them below.`
              : "Report saved. We'll keep comparing new found items and notify you the moment something similar turns up."
            : "Thank you! The item is listed with its photo hidden, and we've checked it against every lost report."}
        </Card>
      )}

      {item.kind === "lost" && (
        <Card className="mb-10 px-4 py-6 sm:px-8">
          <Tracker steps={["Reported", "Match found", "Verify it's yours", "Approved", "Collected"]} current={trackerStep(item, live, claims)} />
        </Card>
      )}

      <div className="grid gap-10 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-10">
          {item.kind === "lost" ? (
            <section>
              <SectionTitle>Possible matches</SectionTitle>
              {live.length ? (
                <div className="space-y-4">
                  {live.map((m) => <MatchCard key={m.id} m={m} claim={claims.find((c) => c.found_id === m.found_id)} />)}
                </div>
              ) : (
                <Empty icon={Package} title="No matches yet" sub="Every new found item is compared with your report automatically. We'll notify you." />
              )}
              {ruledOut.length > 0 && <RuledOut matches={ruledOut} />}
            </section>
          ) : (
            <FinderView item={item} matched={live.length > 0} />
          )}

          <section>
            <SectionTitle>What the agents did</SectionTitle>
            <Activity events={events} />
          </section>
        </div>

        <aside className="space-y-4">
          <SectionTitle>Your report</SectionTitle>
          <ItemPhoto src={item.image_url} category={item.category} className="aspect-[4/3] rounded-xl border border-zinc-200" />
          <dl className="space-y-2 text-[13px] text-zinc-600">
            <div className="flex items-center gap-2"><MapPin className="size-3.5 text-zinc-400" /> {locationName(item.location)}</div>
            <div className="flex items-center gap-2"><Clock className="size-3.5 text-zinc-400" /> {dateTime(item.occurred_at)}</div>
          </dl>
          <div className="flex flex-wrap gap-1.5">
            {[item.category, item.color, item.brand, ...item.public_features].filter(Boolean).map((t) => <Pill key={t!}>{t}</Pill>)}
          </div>
          {item.private_features.length > 0 && (
            <div className="rounded-xl bg-zinc-100/70 p-3">
              <p className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-zinc-500"><Lock className="size-3" /> Private details</p>
              <ul className="space-y-1 text-[13px] text-zinc-700">{item.private_features.map((f) => <li key={f}>{f}</li>)}</ul>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

function trackerStep(item: Item, live: MatchWithItems[], claims: Claim[]) {
  if (item.status === "recovered") return 5;
  const c = claims.find((c) => live.some((m) => m.found_id === c.found_id));
  if (c?.status === "recovered") return 5;
  if (c?.status === "approved") return 4;
  if (c && (c.status === "review" || c.status === "escalated")) return 3;
  if (live.length) return 2;
  return 1;
}

function MatchCard({ m, claim }: { m: MatchWithItems; claim?: Claim }) {
  const f = m.found;
  const hours = (new Date(f.occurred_at).getTime() - new Date(m.lost.occurred_at).getTime()) / 36e5;
  return (
    <Card className="rise overflow-hidden">
      <div className="flex gap-4 p-4">
        <ItemPhoto src={f.image_url} category={f.category} hidden className="size-24 shrink-0 rounded-lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <MatchBadge state={m.state} />
            <span className="font-mono text-[12px] text-zinc-400">signal {pct(m.score)}/100</span>
          </div>
          <p className="mt-1.5 font-medium">{f.title}</p>
          <p className="mt-0.5 text-[13px] text-zinc-500">
            Found at {locationName(f.location)} · {hours >= 0 ? `${Math.round(hours) || "<1"} h after you lost it` : "around when you lost it"}
            {m.lost.location !== f.location && ` · ${walkMinutes(m.lost.location, f.location)} min from where you lost it`}
          </p>
          <p className="mt-0.5 text-[12px] text-zinc-400">{MATCH_STATE[m.state].hint}</p>
        </div>
      </div>
      <div className="grid gap-6 border-t border-zinc-100 bg-zinc-50/50 p-4 sm:grid-cols-2">
        <EvidenceList evidence={m.evidence} show={["supporting", "missing"]} />
        <div>
          <p className="mb-2 text-[12px] font-medium text-zinc-500">How we ranked it</p>
          <Breakdown b={m.breakdown} />
        </div>
      </div>
      <div className="flex items-center justify-between gap-4 border-t border-zinc-100 px-4 py-3">
        <p className="text-[12px] text-zinc-500">This score ranks candidates. It doesn&apos;t prove ownership.</p>
        <div className="w-44 shrink-0">
          {claim ? (
            <Link href={`/claims/${claim.id}`} className="flex justify-end"><ClaimStatusPill status={claim.status} /></Link>
          ) : m.status === "approved" || m.status === "recovered" ? null : (
            <ClaimButton foundId={f.id} label="Verify it's mine" size="md" />
          )}
        </div>
      </div>
    </Card>
  );
}

/** Look-alikes we deliberately rejected: the proof that we don't match on looks alone. */
function RuledOut({ matches }: { matches: MatchWithItems[] }) {
  return (
    <details className="group mt-4 rounded-xl border border-zinc-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-[13px] text-zinc-600">
        <ShieldX className="size-4 text-rose-500" />
        {matches.length} similar-looking item{matches.length > 1 ? "s" : ""} ruled out
        <span className="ml-auto text-zinc-400 group-open:hidden">Show</span>
      </summary>
      <div className="divide-y divide-zinc-100 border-t border-zinc-100">
        {matches.map((m) => (
          <div key={m.id} className="flex gap-3 px-4 py-3 text-[13px]">
            <ItemPhoto src={m.found.image_url} category={m.found.category} hidden className="size-10 shrink-0 rounded-md" />
            <div>
              <p className="font-medium">{m.found.title} <span className="font-normal text-zinc-400">· {locationName(m.found.location)}</span></p>
              <p className="text-rose-600">
                {m.evidence.conflicting.find((c) => c.startsWith("Found") || c.startsWith("Different category")) ?? "Key details conflict with your report"}
              </p>
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}

function FinderView({ item, matched }: { item: Item; matched: boolean }) {
  return (
    <section>
      <SectionTitle>Status</SectionTitle>
      <Card className="divide-y divide-zinc-100">
        <Row label="Held at" value={item.custody ?? "With you"} />
        <Row label="Public listing" value="Live. Photo and identifying details hidden." />
        <Row label="Owner search" value={matched ? "A likely owner has been notified" : "No matching lost report yet: we'll keep checking"} />
        <Row label="Handover" value={item.status === "recovered" ? "Returned to owner ✓" : item.status === "claimed" ? "Owner approved, awaiting pickup" : "Not yet"} />
      </Card>
      {item.custody === "Still with finder" && (
        <p className="mt-3 text-[13px] text-zinc-500">Please drop it at the Security Desk when you can. We&apos;ll update the listing.</p>
      )}
      <div className="mt-4"><ButtonLink variant="secondary" href="/report/found">Turn in another item</ButtonLink></div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 px-4 py-3 text-[13px]">
      <span className="text-zinc-500">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}
