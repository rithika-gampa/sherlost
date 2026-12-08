import { ClaimReview } from "@/components/claim-review";

export default async function AdminClaim({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ClaimReview id={id} back={{ href: "/admin/review", label: "Review" }} itemHref={(i) => `/admin/items/${i}`} />;
}
