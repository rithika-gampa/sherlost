import Link from "next/link";
import { MapPin } from "lucide-react";
import { locationName } from "@/lib/campus";
import { timeAgo } from "@/lib/format";
import type { Item } from "@/lib/types";
import { ItemPhoto, ItemStatusPill } from "./ui";

export function ItemCard({ item, href, hidePhoto, showStatus }: { item: Item; href: string; hidePhoto?: boolean; showStatus?: boolean }) {
  return (
    <Link href={href} className="group block overflow-hidden rounded-xl border border-zinc-200 bg-white transition hover:border-zinc-300 hover:shadow-sm">
      <ItemPhoto src={item.image_url} category={item.category} hidden={hidePhoto} className="aspect-[4/3]" />
      <div className="p-3.5">
        <div className="flex items-start justify-between gap-2">
          <p className="line-clamp-1 text-sm font-medium">{item.title}</p>
          {showStatus && <ItemStatusPill status={item.status} kind={item.kind} />}
        </div>
        <p className="mt-1 flex items-center gap-1 text-[12px] text-zinc-500">
          <MapPin className="size-3" /> {locationName(item.location)} · {timeAgo(item.occurred_at)}
        </p>
      </div>
    </Link>
  );
}

export function ItemRow({ item, href, right }: { item: Item; href: string; right?: React.ReactNode }) {
  return (
    <Link href={href} className="flex items-center gap-4 px-4 py-3 transition hover:bg-zinc-50">
      <ItemPhoto src={item.image_url} category={item.category} className="size-12 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{item.title}</p>
        <p className="mt-0.5 text-[12px] text-zinc-500">
          {item.kind === "lost" ? "Lost" : "Found"} at {locationName(item.location)} · {timeAgo(item.occurred_at)}
        </p>
      </div>
      {right ?? <ItemStatusPill status={item.status} kind={item.kind} />}
    </Link>
  );
}
