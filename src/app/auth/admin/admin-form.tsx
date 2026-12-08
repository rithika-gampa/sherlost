"use client";

import { useActionState } from "react";
import { adminSignIn, adminSignUp } from "@/app/actions/auth";
import { Field, FormError, Submit } from "../fields";

export function AdminForm({ signUp }: { signUp: boolean }) {
  const [state, action] = useActionState(signUp ? adminSignUp : adminSignIn, null);
  return (
    <form action={action} className="space-y-4">
      {signUp && <Field label="Your name" name="name" required maxLength={40} autoComplete="name" defaultValue={state?.name} />}
      <Field label="Email" name="email" type="email" required autoComplete="email" inputMode="email" defaultValue={state?.email} />
      <Field
        label="Password"
        name="password"
        type="password"
        required
        autoComplete={signUp ? "new-password" : "current-password"}
        minLength={signUp ? 8 : undefined}
        hint={signUp ? "(8+ characters)" : undefined}
      />
      <FormError error={state?.error} />
      <Submit pending="One moment…">{signUp ? "Create account" : "Sign in"}</Submit>
    </form>
  );
}
