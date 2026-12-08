import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { ReportForm } from "@/components/report-form";

export default async function ReportPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (kind !== "lost" && kind !== "found") notFound();
  return (
    <>
      <PageHeader
        back={{ href: "/", label: "Home" }}
        title={kind === "lost" ? "Report a lost item" : "Turn in a found item"}
        sub={kind === "lost" ? "The more specific the details, the faster we can tell your item apart from look-alikes." : "Thank you! A photo and a location are enough."}
      />
      <ReportForm kind={kind} />
    </>
  );
}
