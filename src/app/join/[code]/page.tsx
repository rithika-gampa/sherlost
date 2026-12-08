import { CalendarDays, MapPin } from "lucide-react";
import { joinSpace } from "@/app/actions/auth";
import { requireUser } from "@/lib/session";
import { hasEnded, spaceByCode } from "@/lib/spaces";
import { locationName } from "@/lib/campus";
import { Button, ButtonLink, Card } from "@/components/ui";
import { eventWhen } from "@/app/events/format";

/** Where the event QR code lands. One tap joins the event. */
export default async function Join({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const [space, user] = await Promise.all([spaceByCode(code), requireUser()]);

  if (!space || space.kind !== "event" || hasEnded(space))
    return (
      <Card className="mx-auto mt-8 max-w-sm p-6 text-center">
        <p className="font-medium">{space ? `${space.name} has ended` : "This code isn't valid"}</p>
        <p className="mt-1 text-[13px] text-zinc-500">
          {space ? "Lost something there? The campus Lost & Found office has everything that wasn't claimed." : "Check the code on the poster, or report through the campus lost & found."}
        </p>
        <ButtonLink href="/" variant="secondary" className="mt-5 w-full">Go to campus lost &amp; found</ButtonLink>
      </Card>
    );

  return (
    <Card className="mx-auto mt-8 max-w-sm p-6">
      <p className="text-[12px] font-medium uppercase tracking-widest text-zinc-400">Event lost &amp; found</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">{space.name}</h1>
      <div className="mt-3 space-y-1.5 text-[13px] text-zinc-600">
        <p className="flex items-center gap-2"><MapPin className="size-3.5 text-zinc-400" />{space.venue ? locationName(space.venue) : "Campus"} · help desk: {space.custody ?? "–"}</p>
        <p className="flex items-center gap-2"><CalendarDays className="size-3.5 text-zinc-400" />{eventWhen(space)}</p>
      </div>
      <p className="mt-5 text-[13px] text-zinc-500">See what&apos;s been turned in at this event, and report anything you lose or find. The organisers handle it at the help desk.</p>
      <form action={joinSpace.bind(null, space.join_code!)} className="mt-5">
        <Button size="lg" className="w-full">Join as {user.name.split(" ")[0]}</Button>
      </form>
    </Card>
  );
}
