import Link from "next/link";
import { Plus, QrCode } from "lucide-react";
import { requireAdmin } from "@/lib/session";
import { adminSpaces, spaceCounts, spaceStatus } from "@/lib/spaces";
import { ButtonLink, Card, Empty, PageHeader, SectionTitle } from "@/components/ui";
import { Counts, KindPill, StatusPill, spaceLine } from "@/components/admin/space-bits";

const ORDER = { live: 0, upcoming: 1, ended: 2 } as const;

/** The admin's own spaces with counts only: no personal data on this page. */
export default async function AdminDashboard() {
  const admin = await requireAdmin();
  const spaces = await adminSpaces(admin.id);
  const counts = await spaceCounts(spaces.map((s) => s.id));
  const names = new Map(spaces.map((s) => [s.id, s.name]));
  const groups = [
    { title: "Campuses", list: spaces.filter((s) => s.kind === "campus") },
    // Live first, then upcoming, then ended (each already in start order).
    { title: "Events", list: spaces.filter((s) => s.kind === "event").sort((a, b) => ORDER[spaceStatus(a)] - ORDER[spaceStatus(b)]) },
  ].filter((g) => g.list.length);

  return (
    <>
      <PageHeader
        title="Your spaces"
        sub="Each campus or event has its own QR code. People who scan it report and match items there."
        action={<ButtonLink href="/admin/spaces/new"><Plus className="size-4" /> New space</ButtonLink>}
      />

      {spaces.length === 0 ? (
        <Empty
          icon={QrCode}
          title="No spaces yet"
          sub="Create a campus or an event to get a QR code people can scan."
          action={<ButtonLink href="/admin/spaces/new" size="sm"><Plus className="size-4" /> New space</ButtonLink>}
        />
      ) : (
        <div className="space-y-10">
          {groups.map((g) => (
            <section key={g.title}>
              <SectionTitle>{g.title}</SectionTitle>
              <div className="grid gap-3 md:grid-cols-2">
                {g.list.map((s) => (
                  <Link key={s.id} href={`/admin/spaces/${s.id}`} className="group">
                    <Card className="h-full p-5 transition group-hover:border-zinc-300">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{s.name}</p>
                          <p className="mt-0.5 truncate text-[13px] text-zinc-500">
                            {spaceLine(s, s.parent_id ? names.get(s.parent_id) : undefined) || "No venue set"}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-1.5">
                          <KindPill space={s} />
                          <StatusPill space={s} />
                        </div>
                      </div>
                      <Counts counts={counts.get(s.id)!} className="mt-5 border-t border-zinc-100 pt-4" />
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
