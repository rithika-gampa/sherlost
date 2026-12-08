import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { Download, Maximize2, Plus } from "lucide-react";
import { db } from "@/lib/supabase";
import { requireAdmin } from "@/lib/session";
import { adminSpaces, spaceCounts } from "@/lib/spaces";
import { joinUrl } from "@/lib/origin";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { Counts, KindPill, StatusPill, spaceLine } from "@/components/admin/space-bits";
import { SpaceForm } from "@/components/admin/space-form";
import { DeleteSpace } from "@/components/admin/delete-space";
import { RegenerateCode } from "@/components/admin/regenerate-code";

const QR_COLORS = { dark: "#18181b", light: "#ffffff" };

export default async function SpacePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, admin] = await Promise.all([params, requireAdmin()]);
  const mine = await adminSpaces(admin.id);
  const space = mine.find((s) => s.id === id);
  if (!space) notFound();

  const children = mine.filter((s) => s.parent_id === id);
  const parent = space.parent_id ? mine.find((s) => s.id === space.parent_id) : undefined;
  const campuses = mine.filter((s) => s.kind === "campus" && s.id !== id).map(({ id, name }) => ({ id, name }));

  const [counts, { data: members }] = await Promise.all([
    spaceCounts([id]),
    db.from("profiles").select("id").in("space_id", [id, ...children.map((c) => c.id)]),
  ]);
  const c = counts.get(id)!;

  const code = space.join_code;
  const join = code ? await joinUrl(code) : null;
  const [svg, png] = join
    ? await Promise.all([
        QRCode.toString(join.url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: QR_COLORS }),
        QRCode.toDataURL(join.url, { width: 1024, margin: 2, errorCorrectionLevel: "M", color: QR_COLORS }),
      ])
    : [null, null];

  const memberCount = (members ?? []).length;
  const consequences = [
    children.length ? `${children.length} event${children.length === 1 ? "" : "s"} inside it,` : null,
    `${memberCount} member account${memberCount === 1 ? "" : "s"}, and every report, match, claim and chat in it.`,
  ].filter(Boolean).join(" ");

  return (
    <>
      <PageHeader
        back={{ href: "/admin", label: "Spaces" }}
        title={space.name}
        sub={spaceLine(space, parent?.name) || undefined}
        action={<div className="flex gap-1.5"><KindPill space={space} /><StatusPill space={space} /></div>}
      />

      <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-10">
          <Card className="p-5"><Counts counts={c} /></Card>

          {space.kind === "campus" && (
            <section>
              <SectionTitle aside={
                <Link href={`/admin/spaces/new?kind=event&parent=${id}`} className="flex items-center gap-1 text-[13px] text-zinc-500 hover:text-zinc-900">
                  <Plus className="size-3.5" /> New event here
                </Link>
              }>Events in this campus</SectionTitle>
              {children.length ? (
                <Card className="divide-y divide-zinc-100 overflow-hidden">
                  {children.map((e) => (
                    <Link key={e.id} href={`/admin/spaces/${e.id}`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm transition hover:bg-zinc-50">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{e.name}</span>
                        <span className="block truncate text-[12px] text-zinc-500">{spaceLine(e)}</span>
                      </span>
                      <StatusPill space={e} />
                    </Link>
                  ))}
                </Card>
              ) : (
                <p className="text-[13px] text-zinc-500">None yet. Events inside a campus are matched with its reports too.</p>
              )}
            </section>
          )}

          <section>
            <SectionTitle>Details</SectionTitle>
            <Card className="p-6"><SpaceForm space={space} campuses={campuses} /></Card>
          </section>

          <section>
            <SectionTitle>Danger zone</SectionTitle>
            <DeleteSpace id={id} name={space.name} consequences={consequences} />
          </section>
        </div>

        <aside>
          <Card className="p-5 lg:sticky lg:top-20">
            <div className="mb-4 flex items-center justify-between">
              <p className="text-[13px] font-medium">QR code</p>
              {code && (
                <Link href={`/admin/spaces/${id}/qr`} className="flex items-center gap-1 text-[12px] text-zinc-500 hover:text-zinc-900">
                  <Maximize2 className="size-3" /> Full screen
                </Link>
              )}
            </div>
            {join && svg && png ? (
              <>
                <div className="mx-auto aspect-square w-full max-w-[240px] [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />
                <p className="mt-4 text-center font-mono text-lg font-semibold tracking-[0.3em]">{code}</p>
                <a href={join.url} className="mt-1 block break-all text-center text-[11px] text-zinc-400 hover:text-zinc-700">{join.url}</a>
                <div className="mt-4 space-y-2">
                  <a
                    href={png}
                    download={`${id}-qr.png`}
                    className="flex h-8 w-full items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-white text-[13px] font-medium transition hover:bg-zinc-50"
                  >
                    <Download className="size-3.5" /> Download PNG
                  </a>
                  <RegenerateCode id={id} />
                </div>
                <p className="mt-4 text-[12px] leading-relaxed text-zinc-500">
                  Scanning creates an account in this space.
                  {join.lan && " Phones must be on the same Wi-Fi as this laptop."}
                </p>
              </>
            ) : (
              <div className="space-y-3 text-center">
                <p className="text-[13px] text-zinc-500">This space has no code yet.</p>
                <RegenerateCode id={id} />
              </div>
            )}
          </Card>
        </aside>
      </div>
    </>
  );
}
