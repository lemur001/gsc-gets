import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workspaceUserId } from "@/lib/team/workspace";

// GET /api/gsc/similar?siteId=…  → { sites: [{ siteId, shared }] }
//
// Which of the workspace's sites rank for the same searches as this one: its top queries by
// impressions (the stored 90-day query totals), then how many of those each other site also has.
// Brand searches drop out by themselves, since no other site ranks for them.

const TOP_QUERIES = 200;
const MIN_SHARED = 3;

export async function GET(req: NextRequest) {
  const userId = await workspaceUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const siteId = req.nextUrl.searchParams.get("siteId") ?? "";
  const site = await prisma.site.findFirst({ where: { id: siteId, userId }, select: { id: true } });
  if (!site) return NextResponse.json({ error: "Site not found" }, { status: 404 });

  const top = await prisma.dailyMetric.groupBy({
    by: ["query"],
    where: { siteId, query: { not: "" }, searchType: "web" },
    _sum: { impressions: true },
    orderBy: { _sum: { impressions: "desc" } },
    take: TOP_QUERIES,
  });
  const queries = top.map(r => r.query);
  if (!queries.length) return NextResponse.json({ sites: [], queries: 0 });

  const others = await prisma.site.findMany({
    where: { userId, archivedAt: null, id: { not: siteId } },
    select: { id: true },
  });
  const pairs = await prisma.dailyMetric.groupBy({
    by: ["siteId", "query"],
    where: { siteId: { in: others.map(o => o.id) }, query: { in: queries }, searchType: "web" },
  });
  const shared = new Map<string, number>();
  for (const p of pairs) shared.set(p.siteId, (shared.get(p.siteId) ?? 0) + 1);

  const sites = [...shared.entries()]
    .filter(([, n]) => n >= MIN_SHARED)
    .sort((a, b) => b[1] - a[1])
    .map(([id, n]) => ({ siteId: id, shared: n }));
  return NextResponse.json({ sites, queries: queries.length });
}
