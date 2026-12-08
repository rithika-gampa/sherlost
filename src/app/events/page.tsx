import Link from "next/link";
import { CalendarDays, MapPin } from "lucide-react";
import { requireUser } from "@/lib/session";
import { allSpaces, hasEnded, isLive, mySpaces } from "@/lib/spaces";
import { locationName } from "@/lib/campus";
import { Card, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { CreateEventForm } from "./create-form";
import { eventWhen } from "./format";

export default async function Events() {
  const user = await requireUser();
  // The campus office oversees every event; everyone else sees the events they organise or joined.
  const events =
    user.role === "admin"
      ? (await allSpaces()).filter((s) => s.kind === "event").map((s) => ({ ...s, role: "organiser" as const }))
      : (await mySpaces(user.id)).filter((s) => s.kind === "event");
  const organising = events.filter((e) => e.role === "organiser");
  const attending = events.filter((e) => e.role !== "organiser");

  return (
    <>
      <PageHeader title="Events" sub="Running a fest, hackathon or sports day? Give it its own lost & found. Attendees join by scanning a QR code." />
      <div className="grid gap-10 lg:grid-cols-[1fr_380px]">
        <div className="space-y-10">
          <section>
            <SectionTitle>{user.role === "admin" ? "All events" : "Organising"}</SectionTitle>
            {organising.length ? (
              <Card className="divide-y divide-zinc-100 overflow-hidden">
                {organising.map((e) => <EventRow key={e.id} e={e} href={`/events/${e.id}`} />)}
              </Card>
            ) : (
              <p className="text-[13px] text-zinc-500">You&apos;re not organising any events. Create one to get a QR code for attendees.</p>
            )}
          </section>
          {attending.length > 0 && (
            <section>
              <SectionTitle>Joined</SectionTitle>
              <Card className="divide-y divide-zinc-100 overflow-hidden">
                {attending.map((e) => <EventRow key={e.id} e={e} />)}
              </Card>
            </section>
          )}
        </div>
        <Card className="h-fit p-5">
          <p className="mb-4 text-sm font-medium">New event</p>
          <CreateEventForm />
        </Card>
      </div>
    </>
  );
}

function EventRow({ e, href }: { e: Parameters<typeof isLive>[0]; href?: string }) {
  const body = (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600"><CalendarDays className="size-[18px]" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{e.name}</span>
        <span className="mt-0.5 flex items-center gap-1 text-[12px] text-zinc-500"><MapPin className="size-3" />{e.venue ? locationName(e.venue) : "Campus"} · {eventWhen(e)}</span>
      </span>
      {isLive(e) ? <Pill tone="green" dot>Live</Pill> : hasEnded(e) ? <Pill>Ended</Pill> : <Pill tone="blue">Upcoming</Pill>}
    </>
  );
  return href ? (
    <Link href={href} className="flex items-center gap-4 px-4 py-3 transition hover:bg-zinc-50">{body}</Link>
  ) : (
    <div className="flex items-center gap-4 px-4 py-3">{body}</div>
  );
}
