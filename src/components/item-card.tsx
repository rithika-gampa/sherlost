import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { locationName } from "@/lib/campus";
import { timeAgo } from "@/lib/format";
import type { Claim, Item, MatchState } from "@/lib/types";
import { ButtonLink, ClaimStatusPill, ItemPhoto, ItemStatusPill, MatchBadge } from "./ui";

/** One of the user's own reports in a list. */
export function ItemRow({ item, href, right }: { item: Item; href: string; right?: React.ReactNode }) {
  return (
    <Link href={href} className="flex min-h-16 items-center gap-3 px-3 py-3 transition hover:bg-ground sm:gap-4 sm:px-4">
      <ItemPhoto src={item.image_url} category={item.category} className="size-12 shrink-0 border-2 border-ink" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-bold tracking-tight">{item.title}</p>
        <p className="meta mt-1 truncate text-muted">
          {item.kind === "lost" ? "Lost" : "Found"} · {locationName(item.location)} · {timeAgo(item.occurred_at)}
        </p>
      </div>
      {right ?? <ItemStatusPill status={item.status} kind={item.kind} />}
    </Link>
  );
}

/**
 * A match shown to the owner of a lost item. Deliberately only title, category, colour and strength:
 * no photo, place, time or finder. The owner proves it's theirs on /matches/<id>.
 */
export function MatchCard({ id, state, title, category, color, claim }: {
  id: string;
  state: MatchState;
  title: string;
  category: string;
  color: string | null;
  claim?: Pick<Claim, "id" | "status">;
}) {
  return (
    <div className="rise border-2 border-ink bg-white p-4">
      <MatchBadge state={state} />
      <p className="mt-3 text-xl font-bold leading-tight tracking-tight">{title}</p>
      <p className="meta mt-1.5 text-muted">{[category, color].filter(Boolean).join(" · ")}</p>
      <div className="mt-4">
        {claim ? (
          <Link href={`/claims/${claim.id}`} className="flex min-h-11 items-center justify-between gap-3 border-2 border-ink px-3 hover:bg-ground">
            <ClaimStatusPill status={claim.status} />
            <span className="flex items-center gap-1 text-[14px] font-bold">Open <ArrowRight className="size-4" /></span>
          </Link>
        ) : (
          <ButtonLink href={`/matches/${id}`} className="w-full">Is this yours? Verify <ArrowRight className="size-4" /></ButtonLink>
        )}
      </div>
    </div>
  );
}
