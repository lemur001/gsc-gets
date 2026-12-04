import { NextResponse } from "next/server";
import { workspaceUserId } from "@/lib/team/workspace";
import { execFile as execFileCb } from "child_process";
import { promisify } from "util";
import { readFileSync } from "fs";
import { join } from "path";

const execFile = promisify(execFileCb);

function pkgVersion(): string {
  try { return JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")).version || ""; }
  catch { return ""; }
}

// GET /api/system/version → { version, local }: the package version and the checked-out commit.
// Local only. This fork does not track an upstream repo, so there is no update check.
export async function GET() {
  const workspaceId = await workspaceUserId();
  if (!workspaceId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let local: string | null = null;
  try {
    const { stdout } = await execFile("git", ["rev-parse", "--short", "HEAD"], { cwd: process.cwd(), timeout: 5000 });
    local = stdout.trim() || null;
  } catch { /* not a git checkout (Docker image) */ }
  return NextResponse.json({ version: pkgVersion(), local });
}
