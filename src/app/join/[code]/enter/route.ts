import { NextResponse, type NextRequest } from "next/server";
import { spaceByCode } from "@/lib/spaces";
import { cookieOptions, deviceAccounts, SPACE_COOKIE, touch } from "@/lib/auth/device";

/**
 * Auto sign-in for a known device: /join/<CODE> sends it here when the device already has an
 * account in the space. Server components can't set cookies, so the space cookie is set here.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const space = await spaceByCode(code);
  const account = space && (await deviceAccounts()).find((a) => a.role !== "admin" && a.space_id === space.id);

  if (!space || !account) return NextResponse.redirect(new URL(`/join/${encodeURIComponent(code)}?form=1`, req.url), 303);

  await touch(account, true);
  const res = NextResponse.redirect(new URL("/", req.url), 303);
  res.cookies.set(SPACE_COOKIE, space.id, cookieOptions);
  return res;
}
