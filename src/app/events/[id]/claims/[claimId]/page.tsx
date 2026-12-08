import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { getClaim } from "@/lib/queries";
import { isOrganiser } from "@/lib/spaces";
import { ClaimReview } from "@/components/claim-review";

export default async function EventClaim({ params }: { params: Promise<{ id: string; claimId: string }> }) {
  const { id, claimId } = await params;
  const [user, claim] = await Promise.all([currentUser(), getClaim(claimId)]);
  if (!claim || claim.found.space_id !== id) notFound();
  if (user.role !== "admin" && !(await isOrganiser(user.id, id))) redirect("/events");
  return <ClaimReview id={claimId} back={{ href: `/events/${id}`, label: "Event" }} />;
}
