import { PageHeader } from "@/components/ui";
import { ReviewQueue } from "./queue";

export default function Review() {
  return (
    <>
      <PageHeader title="Review" sub="Claims and matches waiting for a decision. AI recommends; you decide." />
      <ReviewQueue />
    </>
  );
}
