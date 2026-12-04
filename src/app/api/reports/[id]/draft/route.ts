// The automatic opening paragraph for the period a send would cover now, so the operator can
// read and edit it before sending. Read capability: it changes nothing.
import { NextResponse } from "next/server";
import { workspaceUserId } from "@/lib/team/workspace";
import { draftSummary, reportsSchemaMissing } from "@/lib/reports/store";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const userId = await workspaceUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  try {
    const res = await draftSummary(userId, id);
    if ("error" in res) return NextResponse.json({ error: res.error }, { status: res.error === "not_found" ? 404 : 400 });
    return NextResponse.json(res, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (reportsSchemaMissing(e)) return NextResponse.json({ error: "not_migrated" }, { status: 503 });
    console.warn("[reports] draft failed:", e);
    return NextResponse.json({ error: "reports_error" }, { status: 500 });
  }
}
