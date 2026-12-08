import { notFound, redirect } from "next/navigation";
import { CircleCheck, Clock, ShieldAlert, PackageCheck } from "lucide-react";
import { requireUser } from "@/lib/session";
import { getClaim } from "@/lib/queries";
import { locationName } from "@/lib/campus";
import { dateTime } from "@/lib/format";
import { Card, ClaimStatusPill, ItemPhoto, PageHeader } from "@/components/ui";
import { ClaimForm } from "@/components/claim-form";
import { Tracker } from "@/components/tracker";

export default async function ClaimPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [claim, user] = await Promise.all([getClaim(id), requireUser()]);
  if (!claim) notFound();
  if (claim.claimant_id !== user.id) redirect(user.role === "admin" ? `/admin/claims/${id}` : "/");
  const f = claim.found;
  const step = { awaiting_location: 0, awaiting_answers: 0, finder_review: 1, connected: 2, returned: 3, review: 1, escalated: 1, approved: 2, rejected: 1, recovered: 3 }[claim.status];

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back={{ href: "/my", label: "My reports" }} title={`Claim: ${f.title}`} sub={`Found at ${locationName(f.location)} · ${dateTime(f.occurred_at)}`} action={<ClaimStatusPill status={claim.status} />} />

      <Card className="mb-8 px-4 py-6 sm:px-8">
        <Tracker steps={["Answer questions", "Staff review", "Pick up", "Recovered"]} current={step} />
      </Card>

      <div className="mb-8 flex items-center gap-4">
        <ItemPhoto src={f.image_url} category={f.category} hidden={claim.status !== "approved" && claim.status !== "recovered"} className="size-20 shrink-0 rounded-xl" />
        <p className="text-[13px] text-zinc-500">
          {claim.status === "awaiting_answers"
            ? "To keep belongings safe, we only hand items over when the claimant can describe details that aren't shown publicly."
            : "Thanks. Here's where things stand."}
        </p>
      </div>

      {claim.status === "awaiting_answers" && (
        <Card className="p-6">
          <ClaimForm claimId={claim.id} questions={claim.questions.map(({ id, question }) => ({ id, question }))} />
        </Card>
      )}

      {(claim.status === "review" || claim.status === "escalated") && (
        <Status icon={<Clock className="size-5 text-amber-600" />} title="A staff member is reviewing your claim" body="We've compared your answers with the finder's record and passed them to the Lost & Found office. You'll get a notification with pickup details once it's approved." />
      )}
      {claim.status === "approved" && (
        <Status icon={<CircleCheck className="size-5 text-emerald-600" />} title="Approved: ready for pickup" body={claim.collection_instructions ?? ""} tone="green" />
      )}
      {claim.status === "recovered" && (
        <Status icon={<PackageCheck className="size-5 text-emerald-600" />} title="Recovered" body={`Handed over ${claim.handover ? dateTime(claim.handover.at) : ""}. Glad you got it back!`} tone="green" />
      )}
      {claim.status === "rejected" && (
        <Status icon={<ShieldAlert className="size-5 text-zinc-500" />} title="Claim not approved" body="The details provided didn't match the finder's record. If you think this is a mistake, visit the Lost & Found Office in the Admin Block with any proof of ownership." />
      )}
    </div>
  );
}

function Status({ icon, title, body, tone }: { icon: React.ReactNode; title: string; body: string; tone?: "green" }) {
  return (
    <Card className={`rise flex gap-4 p-6 ${tone === "green" ? "border-emerald-200 bg-emerald-50/40" : ""}`}>
      {icon}
      <div>
        <p className="font-medium">{title}</p>
        <p className="mt-1 text-sm leading-relaxed text-zinc-600">{body}</p>
      </div>
    </Card>
  );
}
