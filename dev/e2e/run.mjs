// `pnpm e2e`: build the plugin, get the pinned Obsidian (cached), build a throwaway vault, start Obsidian headless,
// take screenshots, stop our own process. Local dev tool, not part of CI. See docs/developer-guide.md.
// Env: UI_LANG=de|en (Obsidian language, default en), BC_E2E_PORT (default 9333), BC_E2E_CACHE, BC_E2E_OBSIDIAN_DIR,
//      HEADLESS=0 (show the window), SKIP_BUILD=1, KEEP=1 (leave Obsidian running; stop it with the printed PID).
import { spawnSync } from "node:child_process";
import path from "node:path";
import { ensureObsidian, setupVault, startObsidian } from "./obsidian.mjs";
import { shoot } from "./shoot.mjs";

const repo = path.resolve(import.meta.dirname, "..", "..");
const runDir = path.join(import.meta.dirname, ".run");
const keep = process.env.KEEP === "1";
const port = Number(process.env.BC_E2E_PORT ?? 9333);

if (process.env.SKIP_BUILD !== "1") {
  const build = spawnSync("pnpm", ["build"], { cwd: repo, stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);
}
const appDir = await ensureObsidian();
const { vault, userdata } = setupVault(repo, runDir, process.env.UI_LANG ?? "en");
console.log(`vault: ${vault}\nuserdata: ${userdata}`);

const obsidian = await startObsidian({
  appDir,
  userdata,
  port,
  logFile: path.join(runDir, "obsidian.log"),
  headless: process.env.HEADLESS !== "0",
  keep,
});
console.log(`obsidian pid ${obsidian.pid}`);
const stop = () => keep || obsidian.stop();
process.on("SIGINT", () => (stop(), process.exit(130)));
let result;
try {
  result = await shoot({ port, outDir: path.join(runDir, "shots"), lang: process.env.UI_LANG ?? "en", runDir });
} finally {
  stop();
}
if (keep) console.log(`Obsidian left running, stop it with: kill ${obsidian.pid}`);
if (result.failed) {
  console.error(`e2e failed: ${result.failed} error(s) in the Obsidian console, see above`);
  process.exit(1);
}
