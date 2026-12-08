import Link from "next/link";
import { ArrowRight, Search, HandHeart } from "lucide-react";
import { db } from "@/lib/supabase";
import { currentUser } from "@/lib/session";
import { currentSpace } from "@/lib/spaces";
import { locationName } from "@/lib/campus";
import { claimsBy } from "@/lib/queries";
import { ItemCard, ItemRow } from "@/components/item-card";
import { ClaimStatusPill, SectionTitle, Card } from "@/components/ui";
import type { Item } from "@/lib/types";

export default async function Home() {
  const user = await currentUser();
  const space = await currentSpace(user.id);
  const event = space.kind === "event" ? space : null;
  let recentQ = db.from("items").select("*").eq("kind", "found").in("status", ["open", "matched"]).order("occurred_at", { ascending: false }).limit(8);
  if (event) recentQ = recentQ.eq("space_id", event.id);
  const [{ data: mine }, { data: recent }, claims] = await Promise.all([
    db.from("items").select("*").eq("reporter_id", user.id).neq("status", "closed").order("created_at", { ascending: false }).limit(4),
    recentQ,
    claimsBy(user.id),
  ]);
  const activeClaims = claims.filter((c) => c.status !== "rejected" && c.status !== "recovered");

  return (
    <div className="space-y-12">
      <section>
        {event && (
          <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-[12px] font-medium text-accent">
            {event.name}{event.venue ? ` · ${locationName(event.venue)}` : ""}
          </p>
        )}
        <h1 className="text-3xl font-semibold tracking-tight">Hi {user.name.split(" ")[0]}.</h1>
        <p className="mt-1 text-zinc-500">{event ? `What happened at ${event.name}?` : "What happened?"}</p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <ActionCard href="/report/lost" icon={<Search className="size-5" />} title="I lost something" sub="Describe it or add a photo. We'll watch for it and tell you when something similar turns up." />
          <ActionCard href="/report/found" icon={<HandHeart className="size-5" />} title="I found something" sub="Snap a photo and tap where you found it. Takes about 10 seconds." />
        </div>
      </section>

      {(mine?.length || activeClaims.length) ? (
        <section>
          <SectionTitle aside={<Link href="/my" className="text-[13px] text-zinc-500 hover:text-zinc-900">View all</Link>}>Your activity</SectionTitle>
          <Card className="divide-y divide-zinc-100 overflow-hidden">
            {activeClaims.map((c) => (
              <ItemRow key={c.id} item={c.found} href={`/claims/${c.id}`} right={<ClaimStatusPill status={c.status} />} />
            ))}
            {(mine as Item[]).map((i) => <ItemRow key={i.id} item={i} href={`/items/${i.id}`} />)}
          </Card>
        </section>
      ) : null}

      <section>
        <SectionTitle aside={<Link href="/browse" className="text-[13px] text-zinc-500 hover:text-zinc-900">Browse all</Link>}>{event ? "Turned in at this event" : "Recently turned in"}</SectionTitle>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {(recent as Item[] | null)?.map((i) => <ItemCard key={i.id} item={i} href={`/found/${i.id}`} hidePhoto />)}
        </div>
        {!recent?.length && <p className="text-[13px] text-zinc-500">Nothing turned in yet.</p>}
        <p className="mt-3 text-[12px] text-zinc-400">Photos stay hidden so only the real owner can describe the details.</p>
      </section>
    </div>
  );
}

function ActionCard({ href, icon, title, sub }: { href: string; icon: React.ReactNode; title: string; sub: string }) {
  return (
    <Link href={href} className="group flex flex-col rounded-2xl border border-zinc-200 bg-white p-6 transition hover:border-zinc-900 hover:shadow-sm">
      <span className="mb-10 flex size-10 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700 transition group-hover:bg-zinc-900 group-hover:text-white">{icon}</span>
      <span className="flex items-center justify-between text-lg font-semibold tracking-tight">
        {title} <ArrowRight className="size-4 -translate-x-1 text-zinc-400 transition group-hover:translate-x-0 group-hover:text-zinc-900" />
      </span>
      <span className="mt-1 text-sm text-zinc-500">{sub}</span>
    </Link>
  );
}
