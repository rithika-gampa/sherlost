import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { db } from "@/lib/supabase";
import { requireUser } from "@/lib/session";
import { claimsBy } from "@/lib/queries";
import { ItemRow } from "@/components/item-card";
import { Card, ClaimStatusPill, Empty, PageHeader, SectionTitle } from "@/components/ui";
import type { Item } from "@/lib/types";

export default async function My() {
  const user = await requireUser();
  const [{ data }, claims] = await Promise.all([
    db.from("items").select("*").eq("reporter_id", user.id).order("created_at", { ascending: false }),
    claimsBy(user.id),
  ]);
  const items = (data ?? []) as Item[];
  const lost = items.filter((i) => i.kind === "lost"), found = items.filter((i) => i.kind === "found");

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back={{ href: "/", label: "Home" }} title="My reports" />
      <div className="space-y-10">
        {claims.length > 0 && (
          <section>
            <SectionTitle>Things you&apos;re claiming</SectionTitle>
            <Card className="divide-y-2 divide-ink overflow-hidden">
              {/* The found item's photo and place stay hidden from claimants: title and status only. */}
              {claims.map((c) => (
                <Link key={c.id} href={`/claims/${c.id}`} className="flex min-h-14 items-center gap-3 px-4 py-3 transition hover:bg-ground">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.found.title}</span>
                  <ClaimStatusPill status={c.status} />
                  <ArrowRight className="size-4 shrink-0" />
                </Link>
              ))}
            </Card>
          </section>
        )}
        <section>
          <SectionTitle>Lost</SectionTitle>
          {lost.length ? (
            <Card className="divide-y-2 divide-ink overflow-hidden">{lost.map((i) => <ItemRow key={i.id} item={i} href={`/items/${i.id}`} />)}</Card>
          ) : <Empty title="Nothing reported lost" />}
        </section>
        <section>
          <SectionTitle>Found by you</SectionTitle>
          {found.length ? (
            <Card className="divide-y-2 divide-ink overflow-hidden">{found.map((i) => <ItemRow key={i.id} item={i} href={`/items/${i.id}`} />)}</Card>
          ) : <Empty title="Nothing turned in yet" />}
        </section>
      </div>
    </div>
  );
}
