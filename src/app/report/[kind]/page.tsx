import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { ReportForm } from "@/components/report-form";
import { requireUser } from "@/lib/session";
import { getSpace } from "@/lib/spaces";

export default async function ReportPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (kind !== "lost" && kind !== "found") notFound();
  const user = await requireUser();
  const space = user.space_id ? await getSpace(user.space_id) : null;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        back={{ href: "/", label: "Home" }}
        title={kind === "lost" ? "What did you lose?" : "What did you find?"}
        sub={kind === "lost" ? "Add a photo or describe it. Small details help." : "A photo and where you found it is enough."}
      />
      <ReportForm kind={kind} venue={space?.venue ?? null} helpDesk={space?.custody ?? null} />
    </div>
  );
}
