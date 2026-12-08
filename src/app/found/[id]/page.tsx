import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, Clock, ShieldCheck } from "lucide-react";
import { getItem } from "@/lib/queries";
import { requireUser } from "@/lib/session";
import { locationName } from "@/lib/campus";
import { dateTime } from "@/lib/format";
import { Card, ItemPhoto, ItemStatusPill, PageHeader, Pill, ButtonLink } from "@/components/ui";
import { ClaimButton } from "@/components/claim-form";

export default async function FoundItem({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [item, user] = await Promise.all([getItem(id), requireUser()]);
  if (!item || item.kind !== "found") notFound();
  const isFinder = item.reporter_id === user.id;
  const available = item.status === "open" || item.status === "matched";

  return (
    <>
      <PageHeader back={{ href: "/browse", label: "Found on campus" }} title={item.title} sub={`${item.category}${item.color ? ` · ${item.color}` : ""}`} action={<ItemStatusPill status={item.status} kind="found" />} />
      <div className="grid gap-8 lg:grid-cols-[1.2fr_1fr]">
        <ItemPhoto src={item.image_url} category={item.category} hidden={!isFinder && user.role !== "admin"} className="aspect-[4/3] rounded-xl border border-zinc-200" />
        <div className="space-y-6">
          <dl className="space-y-3 text-sm">
            <div className="flex items-center gap-3"><MapPin className="size-4 text-zinc-400" /><dt className="sr-only">Found at</dt><dd>Found at {locationName(item.location)}</dd></div>
            <div className="flex items-center gap-3"><Clock className="size-4 text-zinc-400" /><dt className="sr-only">When</dt><dd>{dateTime(item.occurred_at)}</dd></div>
          </dl>
          {item.public_features.length > 0 && (
            <div className="flex flex-wrap gap-1.5">{item.public_features.map((f) => <Pill key={f}>{f}</Pill>)}</div>
          )}

          {isFinder ? (
            <Card className="p-4 text-sm text-zinc-600">You turned this in. <Link className="font-medium text-zinc-900 underline underline-offset-2" href={`/items/${item.id}`}>See its status</Link></Card>
          ) : available ? (
            <Card className="p-5">
              <p className="flex items-center gap-2 text-sm font-medium"><ShieldCheck className="size-4 text-emerald-600" /> Think it&apos;s yours?</p>
              <p className="mb-4 mt-1 text-[13px] text-zinc-500">
                We&apos;ll ask 2–3 questions about details that aren&apos;t shown here. If your answers match what the finder recorded, staff will arrange pickup.
              </p>
              <ClaimButton foundId={item.id} />
            </Card>
          ) : (
            <Card className="p-4 text-sm text-zinc-500">This item has already been claimed.</Card>
          )}
          {user.role === "admin" && <ButtonLink variant="secondary" href={`/admin/items/${item.id}`}>Open in admin</ButtonLink>}
        </div>
      </div>
    </>
  );
}
