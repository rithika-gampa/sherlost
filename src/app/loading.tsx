import { PageSkeleton } from "@/components/skeletons";

/**
 * Shown instantly on navigation while the next page's server work runs. Because this boundary exists,
 * <Link> prefetches the layout + this skeleton for dynamic pages, so a click paints immediately.
 */
export default function Loading() {
  return <PageSkeleton />;
}
