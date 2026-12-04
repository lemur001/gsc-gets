import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Health check for Railway / container orchestrators. Public on purpose: it reveals nothing
// beyond "the server and its database answer".
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await prisma.$queryRawUnsafe("SELECT 1");
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
