"use client";

import { useState, useTransition } from "react";
import { LoaderCircle } from "lucide-react";
import { deleteSpace } from "@/app/actions/spaces";
import { Button } from "@/components/ui";

/** Two steps: open the panel, then type the name to enable "Delete". */
export function DeleteSpace({ id, name, consequences }: { id: string; name: string; consequences: string }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!open)
    return (
      <Button type="button" variant="danger" size="sm" onClick={() => setOpen(true)}>
        Delete space
      </Button>
    );

  return (
    <div className="space-y-3 rounded-lg border border-rose-200 bg-rose-50/50 p-4">
      <p className="text-[13px] text-zinc-700">
        This permanently deletes <span className="font-medium">{name}</span>: {consequences} Its QR code stops working. This can&apos;t be undone.
      </p>
      <div>
        <label className="label" htmlFor="confirm-name">Type <span className="font-mono">{name}</span> to confirm</label>
        <input id="confirm-name" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className="field" autoFocus />
      </div>
      {error && <p className="text-[13px] text-rose-600">{error}</p>}
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          className="bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300"
          disabled={typed.trim() !== name || pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const res = await deleteSpace(id, typed);
              if (res?.error) setError(res.error);
            })
          }
        >
          {pending && <LoaderCircle className="size-4 animate-spin" />} Yes, delete
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => { setOpen(false); setTyped(""); setError(null); }}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
