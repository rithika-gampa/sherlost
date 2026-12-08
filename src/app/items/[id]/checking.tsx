"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { Card } from "@/components/ui";

const EVERY_MS = 3000;
const MAX_MS = 60000;

/** Shown right after a report while matching runs in the background. Refreshes the page until results arrive (max 60 s). */
export function CheckingForMatches() {
  const router = useRouter();
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    const started = Date.now();
    const t = setInterval(() => {
      if (Date.now() - started >= MAX_MS) {
        clearInterval(t);
        setGaveUp(true);
      } else router.refresh();
    }, EVERY_MS);
    return () => clearInterval(t);
  }, [router]);

  return (
    <Card className="mb-8 flex min-h-14 items-center gap-3 p-4 text-[15px] font-bold" role="status" aria-live="polite">
      {gaveUp ? (
        <span>Saved. Still checking. We&apos;ll notify you when something turns up.</span>
      ) : (
        <>
          <LoaderCircle className="size-5 shrink-0 animate-spin" />
          <span>Saved. Checking for matches…</span>
        </>
      )}
    </Card>
  );
}
