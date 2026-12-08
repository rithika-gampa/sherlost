import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleCheck, CircleX, CircleDashed, ShieldCheck } from "lucide-react";
import { getClaim, getMatch, eventsFor, getItem } from "@/lib/queries";
import { ALL_USERS } from "@/lib/users";
import { dateTime, pct } from "@/lib/format";
import { Activity } from "@/components/activity";
import { DecideClaim, HandoverForm } from "@/components/admin-actions";
import { Card, ClaimStatusPill, ItemPhoto, MatchBadge, PageHeader, Pill, SectionTitle, cx } from "@/components/ui";

const VERDICT = {
  match: { icon: CircleCheck, color: "text-emerald-600", label: "Matches" },
  partial: { icon: CircleDashed, color: "text-amber-500", label: "Partial" },
  mismatch: { icon: CircleX, color: "text-rose-600", label: "Doesn't match" },
};
const REC = { approve: ["Recommend approve", "green"], review: ["Needs your judgement", "amber"], reject: ["Recommend reject", "red"] } as const;

/** Claim review screen, shared by the campus office (/admin) and event organisers (/events/<id>). */
export async function ClaimReview({ id, back, itemHref }: { id: string; back: { href: string; label: string }; itemHref?: (id: string) => string }) {
  const claim = await getClaim(id);
  if (!claim) notFound();
  const f = claim.found;
  const claimant = ALL_USERS.find((u) => u.id === claim.claimant_id);
  const [match, events] = await Promise.all([claim.match_id ? getMatch(claim.match_id) : null, eventsFor({ claim_id: id })]);
  const lostReport = match ? await getItem(match.lost_id) : null;
  const ev = claim.evaluation;
  const ref = `LF-${claim.id.slice(0, 4).toUpperCase()}`;

  return (
    <>
      <PageHeader back={back} title={`Claim ${ref}`} sub={`${claimant?.name} · ${claimant?.department}`} action={<ClaimStatusPill status={claim.status} />} />
      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-8">
          <Card className="flex gap-4 p-4">
            <ItemPhoto src={f.image_url} category={f.category} className="size-24 shrink-0 rounded-lg" />
            <div className="min-w-0">
              {itemHref ? <Link href={itemHref(f.id)} className="font-medium hover:underline">{f.title}</Link> : <span className="font-medium">{f.title}</span>}
              <p className="mt-0.5 text-[13px] text-zinc-500">Held at {f.custody ?? "–"}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-zinc-500">
                {match ? (
                  <>
                    <MatchBadge state={match.state} /> signal {pct(match.score)}
                    {itemHref && <> · <Link href={`/admin/matches/${match.id}`} className="underline underline-offset-2">compare with lost report</Link></>}
                  </>
                ) : (
                  <Pill tone="amber">No matching lost report: claimed straight from the listing</Pill>
                )}
              </div>
            </div>
          </Card>

          <section>
            <SectionTitle>Verification</SectionTitle>
            <Card className="divide-y divide-zinc-100">
              {claim.questions.map((q, i) => {
                const a = claim.answers.find((x) => x.id === q.id)?.answer;
                const r = ev?.results.find((x) => x.id === q.id);
                const V = r ? VERDICT[r.verdict] : null;
                return (
                  <div key={q.id} className="space-y-2 p-4">
                    <p className="text-[13px] font-medium"><span className="mr-1.5 text-zinc-400">{i + 1}.</span>{q.question}</p>
                    <div className="grid gap-3 text-[13px] sm:grid-cols-2">
                      <div className="rounded-lg bg-zinc-50 p-3">
                        <p className="mb-1 text-[11px] uppercase tracking-wider text-zinc-400">Claimant said</p>
                        <p>{a || <span className="text-zinc-400">Not answered yet</span>}</p>
                      </div>
                      <div className="rounded-lg bg-zinc-50 p-3">
                        <p className="mb-1 text-[11px] uppercase tracking-wider text-zinc-400">Finder recorded (hidden)</p>
                        <p>{q.expected || <span className="text-zinc-400">Nothing on record</span>}</p>
                      </div>
                    </div>
                    {V && r && (
                      <p className={cx("flex items-center gap-1.5 text-[12px]", V.color)}>
                        <V.icon className="size-3.5" /> {V.label}: <span className="text-zinc-500">{r.note}</span>
                      </p>
                    )}
                  </div>
                );
              })}
            </Card>
          </section>

          {lostReport && (
            <p className="text-[13px] text-zinc-500">
              Claimant&apos;s own lost report, filed {dateTime(lostReport.created_at)}: &ldquo;{lostReport.description}&rdquo;
            </p>
          )}
        </div>

        <aside className="space-y-6">
          {ev && (
            <Card className="p-5">
              <p className="mb-2 flex items-center gap-1.5 text-[13px] font-medium"><ShieldCheck className="size-3.5 text-zinc-400" /> Verification Agent</p>
              <Pill tone={REC[ev.recommendation][1]} dot>{REC[ev.recommendation][0]}</Pill>
              <p className="mt-3 text-[13px] leading-relaxed text-zinc-600">{ev.summary}</p>
              <p className="mt-3 text-[11px] text-zinc-400">AI assists verification. It does not establish legal ownership.</p>
            </Card>
          )}
          {(claim.status === "review" || claim.status === "escalated") && (
            <Card className="p-5">
              <DecideClaim
                claimId={claim.id}
                recommendation={ev?.recommendation ?? "review"}
                defaultInstructions={f.space_id !== "campus" ? `Collect from ${f.custody ?? "the event help desk"} before the event ends. Bring your college ID and quote ${ref}.` : `Collect from ${f.custody ?? "the Lost & Found Office, Admin Block"}, Mon–Sat, 9:00–17:00. Bring your college ID and quote ${ref}.`}
              />
            </Card>
          )}
          {claim.status === "approved" && (
            <Card className="p-5">
              <p className="mb-1 text-[13px] font-medium">Record handover</p>
              <p className="mb-4 text-[12px] text-zinc-500">The item is only marked recovered once it&apos;s physically handed over.</p>
              <HandoverForm claimId={claim.id} claimantName={claimant?.name ?? ""} />
            </Card>
          )}
          {claim.status === "recovered" && claim.handover && (
            <Card className="border-emerald-200 bg-emerald-50/40 p-5 text-[13px]">
              <p className="font-medium text-emerald-900">Recovered</p>
              <p className="mt-1 text-emerald-800/80">
                Handed to {claim.handover.received_by} on {dateTime(claim.handover.at)}{claim.handover.id_checked ? " · ID checked" : ""}
                {claim.handover.notes ? ` · ${claim.handover.notes}` : ""}
              </p>
            </Card>
          )}
          <Card className="p-5"><p className="mb-3 text-[13px] font-medium">Audit log</p><Activity events={events} compact /></Card>
        </aside>
      </div>
    </>
  );
}
