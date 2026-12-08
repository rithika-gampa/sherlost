import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { requireAdmin } from "@/lib/session";
import { ownedSpace } from "@/lib/spaces";
import { joinUrl } from "@/lib/origin";
import { locationName } from "@/lib/campus";

/** Big QR for a projector or a printed poster. Covers the app chrome. */
export default async function SpaceQr({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, admin] = await Promise.all([params, requireAdmin()]);
  const space = await ownedSpace(admin.id, id);
  if (!space || !space.join_code) notFound();
  const { url } = await joinUrl(space.join_code);
  const svg = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#18181b", light: "#ffffff" } });
  const where = [space.custody, space.venue ? locationName(space.venue) : null].filter(Boolean).join(", ");

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-8 overflow-auto bg-white p-8 text-center">
      <div>
        <p className="text-sm font-medium uppercase tracking-widest text-zinc-400">Lost something? Found something?</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">{space.name}</h1>
        <p className="mt-1 text-zinc-500">Scan to report it.{where && ` Found items go to ${where}.`}</p>
      </div>
      <div className="aspect-square w-[min(60vh,80vw)] [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />
      <div>
        <p className="font-mono text-3xl font-semibold tracking-[0.35em]">{space.join_code}</p>
        <p className="mt-2 text-sm text-zinc-400">{url.replace(/^https?:\/\//, "")}</p>
      </div>
      <Link href={`/admin/spaces/${id}`} className="absolute left-6 top-6 text-[13px] text-zinc-400 hover:text-zinc-900 print:hidden">← Back</Link>
    </div>
  );
}
