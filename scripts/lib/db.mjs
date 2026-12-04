// Database access for the recovery scripts (create-owner, set-password). They run from a plain
// shell, e.g. `railway ssh` or `docker exec`, where the container entrypoint's DATABASE_URL is
// not set, so find the database the same way the app does and refuse to guess.
import "dotenv/config";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

export function resolveDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  // Inside the Docker image the database lives on the volume (Railway sets its mount path).
  const dataDir = process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.DATA_DIR || "/data";
  if (existsSync(`${dataDir}/prod.db`)) return `file:${dataDir}/prod.db`;
  console.error("DATABASE_URL is not set and no database was found at /data/prod.db. Set DATABASE_URL (see .env.template).");
  process.exit(1);
}

// Prisma 7 refuses a bare constructor: the client needs the same driver adapter as src/lib/prisma.ts.
export function createPrisma() {
  const { PrismaClient } = require("../../src/generated/prisma/index.js");
  const { PrismaBetterSqlite3 } = require("@prisma/adapter-better-sqlite3");
  return new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: resolveDatabaseUrl() }) });
}
