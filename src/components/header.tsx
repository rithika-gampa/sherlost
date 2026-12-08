import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/supabase";
import { currentAccount } from "@/lib/session";
import { getSpace } from "@/lib/spaces";
import * as auth from "@/app/actions/auth";
import { AccountMenu, NotificationBell } from "./header-client";

/**
 * Sign out. Uses Agent A's `signOut` from @/app/actions/auth when it exists; until then it clears the demo cookie.
 * Once A's branch is merged this can become `import { signOut } from "@/app/actions/auth"`.
 */
async function signOutAction() {
  "use server";
  const real = (auth as unknown as { signOut?: () => Promise<void> }).signOut;
  if (real) return real();
  (await cookies()).delete("lf_user");
  redirect("/");
}

export async function Header() {
  const user = await currentAccount();
  const admin = user?.role === "admin";
  const [{ data: notes }, space] = await Promise.all([
    user ? db.from("notifications").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(12) : { data: [] },
    user?.space_id ? getSpace(user.space_id) : null,
  ]);

  return (
    <header className="sticky top-0 z-30 border-b-2 border-ink bg-white">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:px-8">
        <Link href={admin ? "/admin" : "/"} className="flex min-h-11 items-center text-[17px] font-bold tracking-[-0.03em]">
          SHARELOST
        </Link>
        {admin && (
          <Link href="/admin" className="meta ml-2 flex min-h-11 items-center px-2 text-muted hover:text-ink">
            Spaces
          </Link>
        )}
        {user && (
          <div className="ml-auto flex min-w-0 items-center gap-1">
            {space && <span className="meta mr-1 max-w-[9rem] truncate border-2 border-ink px-1.5 py-0.5">{space.name}</span>}
            <NotificationBell notes={notes ?? []} />
            <AccountMenu name={user.name} signOut={signOutAction} />
          </div>
        )}
      </div>
    </header>
  );
}
