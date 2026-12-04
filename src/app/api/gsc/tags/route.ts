import { NextRequest, NextResponse } from "next/server";
import { workspaceUserId } from "@/lib/team/workspace";
import { prisma } from "@/lib/prisma";

// GET /api/gsc/tags → { tags }: distinct tags across the workspace's sites (for tag pickers).
export async function GET() {
  const userId = await workspaceUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const sites = await prisma.site.findMany({ where: { userId }, select: { tags: true } });
  const tags = new Set<string>();
  for (const s of sites) {
    if (!s.tags) continue;
    try {
      const arr = JSON.parse(s.tags);
      if (Array.isArray(arr)) { arr.forEach((t: unknown) => tags.add(String(t))); continue; }
    } catch { /* comma-separated fallback */ }
    s.tags.split(",").map(x => x.trim()).filter(Boolean).forEach(t => tags.add(t));
  }
  return NextResponse.json({ tags: [...tags].sort() });
}

// PATCH /api/gsc/tags  { siteId: string, tags: string[] }
export async function PATCH(req: NextRequest) {
  const userId = await workspaceUserId("write");
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { siteId, tags } = await req.json();
  if (!siteId) return NextResponse.json({ error: "Missing siteId" }, { status: 400 });

  // Verify site belongs to user
  const site = await prisma.site.findFirst({ where: { id: siteId, userId } });
  if (!site) return NextResponse.json({ error: "Site not found" }, { status: 404 });

  await prisma.site.update({
    where: { id: siteId },
    data: { tags: JSON.stringify(tags ?? []) },
  });

  return NextResponse.json({ ok: true });
}
