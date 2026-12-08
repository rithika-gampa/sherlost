import Link from "next/link";
import { db } from "@/lib/supabase";
import { currentUser, DEMO_USERS } from "@/lib/session";
import { UserSwitcher, NotificationBell, NavLink } from "./header-client";

export async function Header() {
  const user = await currentUser();
  const { data: notes } = await db
    .from("notifications")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(12);

  const nav =
    user.role === "admin"
      ? [
          { href: "/admin", label: "Overview" },
          { href: "/admin/review", label: "Review" },
          { href: "/admin/items", label: "Items" },
          { href: "/admin/activity", label: "Agent activity" },
        ]
      : [
          { href: "/", label: "Home" },
          { href: "/browse", label: "Found on campus" },
          { href: "/my", label: "My reports" },
        ];

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-5 sm:px-8">
        <Link href={user.role === "admin" ? "/admin" : "/"} className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
          <span className="flex size-6 items-center justify-center rounded-md bg-zinc-900 text-[11px] font-bold text-white">LF</span>
          <span className="hidden sm:inline">Lost &amp; Found</span>
        </Link>
        <nav className="flex items-center gap-1 overflow-x-auto">
          {nav.map((n) => (
            <NavLink key={n.href} href={n.href}>{n.label}</NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <NotificationBell notes={notes ?? []} />
          <UserSwitcher users={DEMO_USERS} current={user.id} />
        </div>
      </div>
    </header>
  );
}
