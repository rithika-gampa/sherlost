"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { regenerateCode } from "@/app/actions/spaces";
import { Button } from "@/components/ui";

/** Asks once in place before replacing the code, because printed QR codes stop working. */
export function RegenerateCode({ id }: { id: string }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!asking)
    return (
      <Button type="button" variant="secondary" size="sm" className="w-full" onClick={() => setAsking(true)}>
        <RefreshCw className="size-3.5" /> Regenerate code
      </Button>
    );

  return (
    <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-left">
      <p className="text-[12px] text-zinc-700">The current QR code and link stop working. Anyone already signed in stays signed in.</p>
      {error && <p className="text-[12px] text-rose-600">{error}</p>}
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await regenerateCode(id);
              if (res?.error) setError(res.error);
              else setAsking(false);
            })
          }
        >
          {pending && <LoaderCircle className="size-4 animate-spin" />} Yes, new code
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => { setAsking(false); setError(null); }}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
