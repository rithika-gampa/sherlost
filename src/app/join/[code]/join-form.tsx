"use client";

import { useActionState } from "react";
import { joinWithPassword } from "@/app/actions/auth";
import { Field, FormError, Submit } from "@/app/auth/fields";

export function JoinForm({ code }: { code: string }) {
  const [state, action] = useActionState(joinWithPassword, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="code" value={code} />
      <Field label="Your name" name="name" required maxLength={40} autoComplete="username" autoCapitalize="words" defaultValue={state?.name} />
      <Field label="Password" name="password" type="password" required autoComplete="current-password" hint="(6+ characters)" />
      <FormError error={state?.error} />
      <Submit pending="One moment…">Continue</Submit>
    </form>
  );
}
