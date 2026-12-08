"use client";

import { useFormStatus } from "react-dom";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui";

/** Labelled input. 16px text on phones so iOS doesn't zoom in on focus. */
export function Field({ label, hint, ...p }: { label: string; hint?: string } & ComponentProps<"input">) {
  return (
    <label className="block">
      <span className="label">
        {label}
        {hint && <span className="font-normal text-zinc-400"> {hint}</span>}
      </span>
      <input className="field h-12 text-base sm:h-11 sm:text-sm" {...p} />
    </label>
  );
}

export function FormError({ error }: { error?: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" aria-live="polite" className="rounded-lg bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
      {error}
    </p>
  );
}

export function Submit({ children, pending: label }: { children: React.ReactNode; pending: string }) {
  const { pending } = useFormStatus();
  return (
    <Button size="lg" className="w-full" disabled={pending}>
      {pending ? label : children}
    </Button>
  );
}
