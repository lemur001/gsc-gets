import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workspaceUserId } from "@/lib/team/workspace";

// The industry a site belongs to (decks, roofing, painters…): free text, used to filter the
// dashboard to one industry. Stored as typed, trimmed; empty clears it.

// GET /api/gsc/industry?siteId=…  → { industry, all: string[] }  (all = every industry in use)
export async function GET(req: NextRequest) {
  const userId = await workspaceUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const siteId = req.nextUrl.searchParams.get("siteId") ?? "";
  const sites = await prisma.site.findMany({ where: { userId }, select: { id: true, industry: true } });
  const site = sites.find(s => s.id === siteId);
  if (!site) return NextResponse.json({ error: "Site not found" }, { status: 404 });
  const all = [...new Set(sites.map(s => s.industry).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b));
  return NextResponse.json({ industry: site.industry, all });
}

// PATCH /api/gsc/industry  { siteId, industry }
export async function PATCH(req: NextRequest) {
  const userId = await workspaceUserId("write");
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { siteId, industry } = await req.json().catch(() => ({}));
  const value = String(industry ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  const site = await prisma.site.findFirst({ where: { id: String(siteId ?? ""), userId }, select: { id: true } });
  if (!site) return NextResponse.json({ error: "Site not found" }, { status: 404 });
  await prisma.site.update({ where: { id: site.id }, data: { industry: value || null } });
  return NextResponse.json({ ok: true, industry: value || null });
}
