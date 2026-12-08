"use client";

import { useState, useTransition } from "react";
import { LoaderCircle } from "lucide-react";
import { createEvent } from "@/app/actions/spaces";
import { CAMPUS } from "@/lib/campus";
import { Button } from "@/components/ui";

const local = (d: Date) => {
  const x = new Date(d);
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 16);
};

export function CreateEventForm() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const now = new Date();
  now.setMinutes(0, 0, 0);

  return (
    <form
      action={(fd) => {
        setError(null);
        // datetime-local has no zone: convert in the browser so the server gets the organiser's local time.
        for (const k of ["starts_at", "ends_at"]) fd.set(k, new Date(String(fd.get(k))).toISOString());
        start(async () => {
          try {
            await createEvent(fd);
          } catch (e) {
            if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
            setError((e as Error).message);
          }
        });
      }}
      className="space-y-4"
    >
      <div>
        <label className="label">Name</label>
        <input name="name" required placeholder="e.g. HackFest 2026" className="field" />
      </div>
      <div>
        <label className="label">Venue</label>
        <select name="venue" defaultValue="auditorium" className="field">
          {CAMPUS.map((l) => <option key={l.key} value={l.key}>{l.name}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Starts</label>
          <input type="datetime-local" name="starts_at" defaultValue={local(now)} className="field" />
        </div>
        <div>
          <label className="label">Ends</label>
          <input type="datetime-local" name="ends_at" defaultValue={local(new Date(+now + 24 * 36e5))} className="field" />
        </div>
      </div>
      <div>
        <label className="label">Help desk <span className="font-normal text-zinc-400">(where found items are kept)</span></label>
        <input name="custody" placeholder="Event help desk" className="field" />
      </div>
      {error && <p className="text-[13px] text-rose-600">{error}</p>}
      <Button className="w-full" disabled={pending}>{pending && <LoaderCircle className="size-4 animate-spin" />} Create event &amp; QR code</Button>
      <p className="text-[12px] text-zinc-400">After the event, the campus Lost &amp; Found office takes over anything unclaimed.</p>
    </form>
  );
}
