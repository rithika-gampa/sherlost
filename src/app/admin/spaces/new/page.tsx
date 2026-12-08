import { requireAdmin } from "@/lib/session";
import { adminSpaces } from "@/lib/spaces";
import { Card, PageHeader } from "@/components/ui";
import { SpaceForm } from "@/components/admin/space-form";

export default async function NewSpace({ searchParams }: { searchParams: Promise<{ kind?: string; parent?: string }> }) {
  const [admin, q] = await Promise.all([requireAdmin(), searchParams]);
  const campuses = (await adminSpaces(admin.id)).filter((s) => s.kind === "campus").map(({ id, name }) => ({ id, name }));
  const kind = q.kind === "event" ? "event" : q.kind === "campus" ? "campus" : undefined;
  const parent = campuses.some((c) => c.id === q.parent) ? q.parent : undefined;

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader back={{ href: "/admin", label: "Spaces" }} title="New space" sub="You get a QR code for it as soon as it's created." />
      <Card className="p-6">
        <SpaceForm campuses={campuses} defaults={{ kind, parent_id: parent }} />
      </Card>
    </div>
  );
}
