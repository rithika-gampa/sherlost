import Link from "next/link";
import { redirect } from "next/navigation";
import { currentAdmin } from "@/lib/session";
import { Card } from "@/components/ui";
import { AdminForm } from "./admin-form";
import { DemoAccounts } from "@/components/demo-accounts";

/** Admin sign-in and sign-up (email + password). Admins manage spaces at /admin. */
export default async function AdminAuth({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  if (await currentAdmin()) redirect("/admin");
  const signUp = (await searchParams).mode === "signup";

  return (
    <div className="mx-auto max-w-sm pt-2">
      <p className="text-[12px] font-medium uppercase tracking-widest text-zinc-400">Admin</p>
      <h1 className="mt-1.5 text-2xl font-semibold tracking-tight">{signUp ? "Create an admin account" : "Sign in"}</h1>
      <p className="mt-2 text-[14px] text-zinc-500">
        {signUp ? "Set up lost & found spaces for your campus and events." : "Manage your campus and event spaces."}
      </p>
      <Card className="mt-6 p-5">
        <AdminForm signUp={signUp} key={signUp ? "up" : "in"} />
      </Card>
      <p className="mt-4 text-center text-[13px] text-zinc-500">
        {signUp ? (
          <>Already have an account? <Link href="/auth/admin" className="font-medium text-zinc-900 underline underline-offset-2">Sign in</Link></>
        ) : (
          <>New here? <Link href="/auth/admin?mode=signup" className="font-medium text-zinc-900 underline underline-offset-2">Create an account</Link></>
        )}
      </p>
      {!signUp && <DemoAccounts admin />}
    </div>
  );
}
