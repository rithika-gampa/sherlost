import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowRight, Clock, Lock, MapPin, Package } from "lucide-react";
import { db } from "@/lib/supabase";
import { requireUser } from "@/lib/session";
import { eventsFor, getItem, matchesFor, type MatchWithItems } from "@/lib/queries";
import { locationName } from "@/lib/campus";
import { dateTime, timeAgo } from "@/lib/format";
import type { Claim, Item } from "@/lib/types";
import { Tracker } from "@/components/tracker";
import { MatchCard } from "@/components/item-card";
import { Card, ClaimStatusPill, cx, Empty, ItemPhoto, ItemStatusPill, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { CheckingForMatches } from "./checking";

export default async function MyItem({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  const [{ id }, { new: isNew }] = await Promise.all([params, searchParams]);
  const [item, user] = await Promise.all([getItem(id), requireUser()]);
  if (!item) notFound();
  if (item.reporter_id !== user.id) redirect("/");

  const [matches, events] = await Promise.all([matchesFor(item), eventsFor({ item_id: [id] })]);
  const checking = Boolean(isNew) && !events.some((e) => e.agent === "matching");
  const live = matches.filter((m) => (m.state === "strong" || m.state === "possible") && m.status !== "rejected");

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        back={{ href: "/my", label: "My reports" }}
        title={item.title}
        sub={<span className="meta">{item.kind === "lost" ? "Reported lost" : "Turned in"} · {timeAgo(item.created_at)}</span>}
        action={<ItemStatusPill status={item.status} kind={item.kind} />}
      />

      {checking ? (
        <CheckingForMatches />
      ) : (
        isNew && (
          <div className="rise mb-8 border-2 border-ink bg-accent p-4 text-[15px] font-bold" role="status">
            {item.kind === "lost"
              ? live.length
                ? `Saved. We found ${live.length} possible match${live.length > 1 ? "es" : ""}.`
                : "Saved. Nothing matches yet. We'll keep looking and notify you."
              : live.length
                ? "Thank you! Someone may have lost this. We've let them know."
                : "Thank you! We'll let the owner know if they report it."}
          </div>
        )
      )}

      {item.kind === "lost" ? <OwnerView item={item} live={live} userId={user.id} checking={checking} /> : <FinderView item={item} />}

      <section className="mt-12">
        <SectionTitle>Your report</SectionTitle>
        <Card className="flex flex-col gap-4 p-4 sm:flex-row">
          <ItemPhoto src={item.image_url} category={item.category} className="aspect-[4/3] w-full shrink-0 border-2 border-ink sm:w-44" />
          <div className="min-w-0 space-y-3">
            <dl className="space-y-1.5 text-[14px] text-muted">
              <div className="flex items-center gap-2"><MapPin className="size-4" /> {locationName(item.location)}</div>
              <div className="flex items-center gap-2"><Clock className="size-4" /> {dateTime(item.occurred_at)}</div>
            </dl>
            <div className="flex flex-wrap gap-1.5">
              {[item.category, item.color, item.brand, ...item.public_features].filter(Boolean).map((t) => <Pill key={t!} tone="blue">{t}</Pill>)}
            </div>
            {item.private_features.length > 0 && (
              <div className="border-2 border-dashed border-ink p-3">
                <p className="meta mb-1.5 flex items-center gap-1.5 text-muted"><Lock className="size-3" /> Only you can see these</p>
                <ul className="space-y-0.5 text-[14px]">{item.private_features.map((f) => <li key={f}>{f}</li>)}</ul>
              </div>
            )}
          </div>
        </Card>
      </section>
    </div>
  );
}

// ---------- Owner of a lost item: matches, with nothing about where or who ----------

async function OwnerView({ item, live, userId, checking }: { item: Item; live: MatchWithItems[]; userId: string; checking: boolean }) {
  const { data } = await db.from("claims").select("*").eq("claimant_id", userId);
  const claims = (data ?? []) as Claim[];
  const claimFor = (m: MatchWithItems) => claims.find((c) => c.match_id === m.id) ?? claims.find((c) => c.found_id === m.found_id);

  return (
    <>
      <Card className="mb-10 px-2 py-5 sm:px-6">
        <Tracker steps={["Reported", "Match found", "Verified", "Connected", "Returned"]} done={progress(item, live, claimFor)} />
      </Card>

      <section>
        <SectionTitle>Possible matches</SectionTitle>
        {live.length ? (
          <div className="space-y-4">
            {live.map((m) => (
              // Only title / category / colour / strength: never the photo, place, time or finder.
              <MatchCard key={m.id} id={m.id} state={m.state} title={m.found.title} category={m.found.category} color={m.found.color} claim={claimFor(m)} />
            ))}
          </div>
        ) : checking ? null : (
          <Empty icon={Package} title="No matches yet" sub="We check every new found item against your report and will notify you." />
        )}
      </section>
    </>
  );
}

/** How many tracker steps are complete. A new report with no matches is 1 ("Reported" only). */
function progress(item: Item, live: MatchWithItems[], claimFor: (m: MatchWithItems) => Claim | undefined) {
  if (item.status === "recovered") return 5;
  const statuses = live.map(claimFor).filter(Boolean).map((c) => c!.status);
  if (statuses.some((s) => s === "returned" || s === "recovered")) return 5;
  if (statuses.some((s) => s === "connected" || s === "approved")) return 4;
  if (statuses.some((s) => s === "finder_review")) return 3;
  if (live.length) return 2;
  return 1;
}

// ---------- Finder of a found item: who is claiming it ----------

async function FinderView({ item }: { item: Item }) {
  const { data } = await db.from("claims").select("*").eq("found_id", item.id).order("created_at", { ascending: false });
  const claims = (data ?? []) as Claim[];
  const ids = [...new Set(claims.map((c) => c.claimant_id))];
  const { data: people } = ids.length ? await db.from("profiles").select("id, name").in("id", ids) : { data: [] };
  const name = (id: string) => (people ?? []).find((p) => p.id === id)?.name ?? "Someone";

  return (
    <section>
      <SectionTitle>People claiming it</SectionTitle>
      {claims.length ? (
        <div className="space-y-3">
          {claims.map((c) => {
            const yourTurn = c.status === "finder_review";
            return (
              <Link
                key={c.id}
                href={`/claims/${c.id}`}
                className={cx("flex min-h-16 items-center gap-3 px-4 py-3", yourTurn ? "press bg-accent" : "border-2 border-ink bg-white hover:bg-ground")}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[16px] font-bold">{name(c.claimant_id)}</p>
                  {yourTurn ? (
                    <p className="mt-0.5 text-[14px] font-bold">Someone answered your questions: review</p>
                  ) : (
                    <p className="meta mt-1 text-muted">{timeAgo(c.created_at)}</p>
                  )}
                </div>
                {!yourTurn && <ClaimStatusPill status={c.status} />}
                <ArrowRight className="size-5 shrink-0" />
              </Link>
            );
          })}
        </div>
      ) : (
        <Empty icon={Package} title="No one has claimed it yet" sub="When the owner proves it's theirs, you'll be asked to confirm." />
      )}
      <p className="mt-4 text-[14px] text-muted">Held at: <span className="font-bold text-ink">{item.custody ?? "With you"}</span></p>
    </section>
  );
}
