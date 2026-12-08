import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { ReportForm } from "@/components/report-form";
import { currentUser } from "@/lib/session";
import { currentSpace, liveEvents } from "@/lib/spaces";

export default async function ReportPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (kind !== "lost" && kind !== "found") notFound();
  const user = await currentUser();
  const [space, live] = await Promise.all([currentSpace(user.id), liveEvents()]);
  const events = (space.kind === "event" && !live.some((e) => e.id === space.id) ? [space, ...live] : live).map((e) => ({ id: e.id, name: e.name, venue: e.venue, custody: e.custody }));
  return (
    <>
      <PageHeader
        back={{ href: "/", label: "Home" }}
        title={kind === "lost" ? "Report a lost item" : "Turn in a found item"}
        sub={kind === "lost" ? "The more specific the details, the faster we can tell your item apart from look-alikes." : "Thank you! A photo and a location are enough."}
      />
      <ReportForm kind={kind} events={events} initialSpace={space.kind === "event" ? space.id : "campus"} />
    </>
  );
}
