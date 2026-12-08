import { db } from "@/lib/supabase";
import { currentUser } from "@/lib/session";
import { claimsBy } from "@/lib/queries";
import { ItemRow } from "@/components/item-card";
import { ButtonLink, Card, ClaimStatusPill, Empty, PageHeader, SectionTitle } from "@/components/ui";
import type { Item } from "@/lib/types";

export default async function My() {
  const user = await currentUser();
  const [{ data }, claims] = await Promise.all([
    db.from("items").select("*").eq("reporter_id", user.id).order("created_at", { ascending: false }),
    claimsBy(user.id),
  ]);
  const items = (data ?? []) as Item[];
  const lost = items.filter((i) => i.kind === "lost"), found = items.filter((i) => i.kind === "found");

  return (
    <>
      <PageHeader title="My reports" action={<ButtonLink href="/report/lost" size="sm">Report lost item</ButtonLink>} />
      <div className="space-y-10">
        {claims.length > 0 && (
          <section>
            <SectionTitle>Claims</SectionTitle>
            <Card className="divide-y divide-zinc-100 overflow-hidden">
              {claims.map((c) => <ItemRow key={c.id} item={c.found} href={`/claims/${c.id}`} right={<ClaimStatusPill status={c.status} />} />)}
            </Card>
          </section>
        )}
        <section>
          <SectionTitle>Lost</SectionTitle>
          {lost.length ? (
            <Card className="divide-y divide-zinc-100 overflow-hidden">{lost.map((i) => <ItemRow key={i.id} item={i} href={`/items/${i.id}`} />)}</Card>
          ) : <Empty title="No lost reports" />}
        </section>
        <section>
          <SectionTitle>Turned in by you</SectionTitle>
          {found.length ? (
            <Card className="divide-y divide-zinc-100 overflow-hidden">{found.map((i) => <ItemRow key={i.id} item={i} href={`/items/${i.id}`} />)}</Card>
          ) : <Empty title="Nothing turned in yet" />}
        </section>
      </div>
    </>
  );
}
