import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { Maximize2, MapPin } from "lucide-react";
import { db } from "@/lib/supabase";
import { currentUser } from "@/lib/session";
import { getSpace, hasEnded, isLive, isOrganiser } from "@/lib/spaces";
import { shareableOrigin } from "@/lib/origin";
import { locationName } from "@/lib/campus";
import { userName } from "@/lib/users";
import { timeAgo } from "@/lib/format";
import type { Claim, Item } from "@/lib/types";
import { Card, ClaimStatusPill, Empty, ItemPhoto, ItemStatusPill, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { eventWhen } from "../format";

export default async function EventDashboard({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [space, user] = await Promise.all([getSpace(id), currentUser()]);
  if (!space || space.kind !== "event") notFound();
  if (user.role !== "admin" && !(await isOrganiser(user.id, id))) redirect("/events");

  const [{ data: itemRows }, { origin, lan }] = await Promise.all([
    db.from("items").select("*").eq("space_id", id).order("created_at", { ascending: false }),
    shareableOrigin(),
  ]);
  const items = (itemRows ?? []) as Item[];
  const { data: claimRows } = items.length
    ? await db.from("claims").select("*, found:items!claims_found_id_fkey(*)").in("found_id", items.map((i) => i.id)).order("updated_at", { ascending: false })
    : { data: [] };
  const claims = (claimRows ?? []) as (Claim & { found: Item })[];
  const todo = claims.filter((c) => ["review", "escalated", "approved"].includes(c.status));

  const joinUrl = `${origin}/join/${space.join_code}`;
  const svg = await QRCode.toString(joinUrl, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#18181b", light: "#ffffff" } });
  const lost = items.filter((i) => i.kind === "lost"), found = items.filter((i) => i.kind === "found");
  const stats = [
    { label: "Lost reports", value: lost.length },
    { label: "Found items", value: found.length },
    { label: "Needs you", value: todo.length },
    { label: "Returned", value: found.filter((i) => i.status === "recovered").length },
  ];

  return (
    <>
      <PageHeader
        back={{ href: "/events", label: "Events" }}
        title={space.name}
        sub={<span className="flex items-center gap-1"><MapPin className="size-3.5" />{space.venue ? locationName(space.venue) : "Campus"} · {eventWhen(space)} · help desk: {space.custody ?? "–"}</span>}
        action={isLive(space) ? <Pill tone="green" dot>Live</Pill> : hasEnded(space) ? <Pill>Ended</Pill> : <Pill tone="blue">Upcoming</Pill>}
      />
      <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-10">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {stats.map((s) => (
              <Card key={s.label} className="p-4">
                <p className="text-[12px] text-zinc-500">{s.label}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{s.value}</p>
              </Card>
            ))}
          </div>

          <section>
            <SectionTitle>Needs you</SectionTitle>
            {todo.length ? (
              <Card className="divide-y divide-zinc-100 overflow-hidden">
                {todo.map((c) => (
                  <Link key={c.id} href={`/events/${id}/claims/${c.id}`} className="flex items-center gap-4 px-4 py-3 transition hover:bg-zinc-50">
                    <ItemPhoto src={c.found.image_url} category={c.found.category} className="size-11 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{c.status === "approved" ? "Hand over: " : "Claim: "}{c.found.title}</p>
                      <p className="mt-0.5 truncate text-[12px] text-zinc-500">{userName(c.claimant_id)} · {c.evaluation?.summary ?? "Awaiting answers"}</p>
                    </div>
                    <ClaimStatusPill status={c.status} />
                  </Link>
                ))}
              </Card>
            ) : (
              <Empty title="Nothing to review" sub="Claims on this event's found items appear here for you to approve and hand over." />
            )}
          </section>

          <section>
            <SectionTitle>Reports at this event</SectionTitle>
            {items.length ? (
              <Card className="divide-y divide-zinc-100 overflow-hidden">
                {items.map((i) => (
                  <div key={i.id} className="flex items-center gap-4 px-4 py-3">
                    <ItemPhoto src={i.image_url} category={i.category} className="size-11 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{i.title}</p>
                      <p className="mt-0.5 text-[12px] text-zinc-500">{i.kind === "lost" ? "Lost" : "Found"} at {locationName(i.location)} · {timeAgo(i.occurred_at)} · {userName(i.reporter_id)}</p>
                    </div>
                    <ItemStatusPill status={i.status} kind={i.kind} />
                  </div>
                ))}
              </Card>
            ) : (
              <Empty title="No reports yet" sub="Put the QR code up at the entrance and the help desk." />
            )}
          </section>
        </div>

        <aside>
          <Card className="sticky top-20 p-5">
            <div className="mb-4 flex items-center justify-between">
              <p className="text-[13px] font-medium">Attendee QR code</p>
              <Link href={`/events/${id}/qr`} className="flex items-center gap-1 text-[12px] text-zinc-500 hover:text-zinc-900"><Maximize2 className="size-3" /> Full screen</Link>
            </div>
            <div className="mx-auto aspect-square w-full max-w-[240px] [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />
            <p className="mt-4 text-center font-mono text-lg font-semibold tracking-[0.3em]">{space.join_code}</p>
            <p className="mt-1 break-all text-center text-[11px] text-zinc-400">{joinUrl}</p>
            <p className="mt-4 text-[12px] leading-relaxed text-zinc-500">
              Scanning joins this event: attendees see only its found items, and their reports come to you.
              {lan && " Phones must be on the same Wi-Fi as this laptop."}
            </p>
          </Card>
        </aside>
      </div>
    </>
  );
}
