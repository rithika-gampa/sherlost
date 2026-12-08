/**
 * Placeholders shown while a page's data loads. Server components, no client JS.
 * Plain zinc blocks with a slow pulse; motion is dropped for people who ask for reduced motion.
 */

function cx(...c: (string | false | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Bone({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse rounded-md bg-zinc-100 motion-reduce:animate-none", className)} />;
}

/** Page title + one line of subtitle, same spacing as PageHeader. */
export function HeaderSkeleton() {
  return (
    <div className="mb-8 space-y-2.5">
      <Bone className="h-7 w-48" />
      <Bone className="h-4 w-72 max-w-full" />
    </div>
  );
}

/** A list of item rows (thumbnail + two lines), like My reports. */
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 p-4">
          <Bone className="size-12 shrink-0 rounded-lg" />
          <div className="flex-1 space-y-2">
            <Bone className="h-4 w-1/2" />
            <Bone className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** A grid of cards, like the admin space list. */
export function CardGridSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="space-y-3 rounded-xl border border-zinc-200 bg-white p-5">
          <Bone className="h-4 w-2/3" />
          <Bone className="h-3 w-1/2" />
          <Bone className="h-8 w-full" />
        </div>
      ))}
    </div>
  );
}

/** Default page placeholder: title and a short list. */
export function PageSkeleton() {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">Loading</span>
      <HeaderSkeleton />
      <ListSkeleton rows={3} />
    </div>
  );
}
