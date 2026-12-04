// `npm start` for installs without Docker. Loads .env first (npm does not), so BIND_ADDR and
// PORT set there are honoured, then hands over to `next start`.
import "dotenv/config";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const host = process.env.BIND_ADDR;
if (!host) {
  console.error("Set BIND_ADDR in .env to the address to listen on, e.g. your LAN address.");
  process.exit(1);
}
const port = process.env.PORT || "3000";

const child = spawn(process.execPath, [fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url)), "start", "-H", host, "-p", port], {
  stdio: "inherit",
});
// A stop we forwarded exits 0; Next dying on its own (OOM kill, crash) exits non-zero, so a
// supervisor with Restart=on-failure brings it back.
let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { stopping = true; child.kill(sig); });
child.on("exit", (code, signal) => process.exit(signal ? (stopping ? 0 : 1) : (code ?? 1)));
