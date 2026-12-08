import Link from "next/link";
import { db } from "@/lib/supabase";
import { userName } from "@/lib/users";
import { pct, timeAgo } from "@/lib/format";
import type { Claim, Item } from "@/lib/types";
import type { MatchWithItems } from "@/lib/queries";
import { Card, ClaimStatusPill, Empty, ItemPhoto, MatchBadge } from "@/components/ui";
import { Inbox } from "lucide-react";

/** Inbox-style queue: escalated claims first, then claims ready for review, then unclaimed strong matches. */
export async function ReviewQueue({ limit }: { limit?: number }) {
  const [{ data: claimRows }, { data: matchRows }] = await Promise.all([
    db.from("claims").select("*, found:items!claims_found_id_fkey(*)").in("status", ["review", "escalated"]).order("updated_at", { ascending: false }),
    db.from("matches").select("*, lost:items!matches_lost_id_fkey(*), found:items!matches_found_id_fkey(*)").eq("status", "pending").in("state", ["strong", "possible"]).order("score", { ascending: false }),
  ]);
  const claims = ((claimRows ?? []) as (Claim & { found: Item })[]).sort((a, b) => (a.status === "escalated" ? -1 : 0) - (b.status === "escalated" ? -1 : 0));
  const matches = (matchRows ?? []) as MatchWithItems[];

  const rows = [
    ...claims.map((c) => ({
      key: c.id,
      href: `/admin/claims/${c.id}`,
      img: c.found,
      title: `Claim: ${c.found.title}`,
      sub: `${userName(c.claimant_id)} · ${c.evaluation?.summary ?? "Awaiting answers"}`,
      pill: <ClaimStatusPill status={c.status} />,
      at: c.updated_at,
    })),
    ...matches.map((m) => ({
      key: m.id,
      href: `/admin/matches/${m.id}`,
      img: m.found,
      title: `${m.lost.title} ↔ ${m.found.title}`,
      sub: `Signal ${pct(m.score)} · ${m.evidence.supporting.length} matching, ${m.evidence.conflicting.length} conflicting, ${m.evidence.missing.length} to confirm`,
      pill: <MatchBadge state={m.state} />,
      at: m.created_at,
    })),
  ].slice(0, limit);

  if (!rows.length) return <Empty icon={Inbox} title="All caught up" sub="New matches and claims will appear here." />;
  return (
    <Card className="divide-y divide-zinc-100 overflow-hidden">
      {rows.map((r) => (
        <Link key={r.key} href={r.href} className="flex items-center gap-4 px-4 py-3 transition hover:bg-zinc-50">
          <ItemPhoto src={r.img.image_url} category={r.img.category} className="size-11 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{r.title}</p>
            <p className="mt-0.5 truncate text-[12px] text-zinc-500">{r.sub}</p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            {r.pill}
            <span className="text-[11px] text-zinc-400">{timeAgo(r.at)}</span>
          </div>
        </Link>
      ))}
    </Card>
  );
}
