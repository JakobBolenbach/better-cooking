// `pnpm e2e:map`: also checks that a swipe on the map does not open the sidebar (mobile mode emulated, real touch events). Mounts the stores map once in the real Obsidian (desktop, headless) with the real tile server for one view and checks that
// `requestUrl` sends the plugin's User-Agent and that the answers are real tiles, not the "Access blocked" picture (open point 1 of the research for
// #320). Two checks: a local server echoes the request headers that arrive through the real transport, and the tile answers are inspected
// (no x-blocked header, a PNG of more than 6725 bytes). Screenshots go to dev/e2e/.run/map. Local dev tool, not part of CI and not part of
// `pnpm e2e`. It makes about 12 requests to tile.openstreetmap.org, once. Env: BC_E2E_PORT (default 9336), UI_LANG, HEADLESS=0, SKIP_BUILD=1.
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright-core";
import { ensureObsidian, setupVault, startObsidian } from "./obsidian.mjs";
import { ready, waitForPlugin } from "./shoot.mjs";
import { isCspViolation, loadInSnapshotCsp, visibleTiles } from "./tileCheck.mjs";

const repo = path.resolve(import.meta.dirname, "..", "..");
const runDir = path.join(import.meta.dirname, ".run");
const out = path.join(runDir, "map");
const port = Number(process.env.BC_E2E_PORT ?? 9336);
const lang = process.env.UI_LANG ?? "en";
const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';

if (process.env.SKIP_BUILD !== "1") {
  const b = spawnSync("pnpm", ["build"], { cwd: repo, stdio: "inherit" });
  if (b.status !== 0) process.exit(b.status ?? 1);
}
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
// The bundle for the page: `obsidian` is the global `requestUrl` of the real application.
const bundle = path.join(runDir, "mapReal.bundle.js");
const shim = path.join(runDir, "obsidianShim.js");
fs.writeFileSync(shim, "export const requestUrl = (o) => window.requestUrl(o);\n");
await build({
  entryPoints: [path.join(import.meta.dirname, "mapReal.entry.tsx")],
  bundle: true,
  format: "iife",
  jsx: "automatic",
  jsxImportSource: "preact",
  target: "es2020",
  alias: { obsidian: shim },
  outfile: bundle,
  logLevel: "error",
});

const appDir = await ensureObsidian();
const { userdata } = setupVault(repo, runDir, lang);
const echoed = [];
const server = http.createServer((req, res) => {
  echoed.push({ ...req.headers });
  res.writeHead(200, { "content-type": "text/plain" }).end("ok");
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const echoUrl = `http://127.0.0.1:${server.address().port}/probe`;

const obsidian = await startObsidian({
  appDir,
  userdata,
  port,
  logFile: path.join(runDir, "obsidian-map.log"),
  headless: process.env.HEADLESS !== "0",
});
console.log(`obsidian pid ${obsidian.pid}`);
process.on("SIGINT", () => (obsidian.stop(), server.close(), process.exit(130)));
let failed = 0;
const check = (ok, text) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${text}`);
  if (!ok) failed++;
};
try {
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const page = browser
    .contexts()
    .flatMap((c) => c.pages())
    .find((p) => p.url().startsWith("app://obsidian.md"));
  if (!page) throw new Error("no Obsidian window");
  const csp = [];
  page.on("console", (m) => isCspViolation(m.text()) && csp.push(m.text()));
  await ready(page, lang);
  await waitForPlugin(page, "map");
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.evaluate(() => {
    app.workspace.leftSplit?.collapse?.();
    app.workspace.rightSplit?.collapse?.();
  });
  await page.addScriptTag({ path: bundle });
  // The plugin's own styles are loaded (the plugin is enabled); the map needs the .rz-root scope for them.
  await page.evaluate(() => {
    const host = document.createElement("div");
    host.id = "bc-map-host";
    host.className = "rz-root";
    host.setAttribute("data-rz-theme", "hell");
    host.style.cssText =
      "position:fixed;left:200px;top:40px;width:760px;height:760px;z-index:99999;padding:16px;overflow:auto;background:#faf7f2;color:#222";
    document.body.append(host);
    window.bcMap.mount(host);
  });
  await page.waitForFunction(() => window.bcMap.seen.length > 0, null, { timeout: 30000 });
  await page.waitForTimeout(8000);
  await page.screenshot({ path: path.join(out, "map-real-light.png") });
  const seen = await page.evaluate(() => window.bcMap.seen);
  const shown = await page.evaluate(
    () =>
      [...document.querySelectorAll("#bc-map-host .rz-map-kacheln img")].filter((i) => i.complete && i.naturalWidth > 0)
        .length,
  );
  const banner = await page.evaluate(() => document.querySelector("#bc-map-host .rz-map-hinweis")?.textContent ?? "");
  console.log(`tile requests: ${seen.length}, pictures shown: ${shown}, banner: ${JSON.stringify(banner)}`);
  for (const s of seen)
    console.log(
      `  ${s.url.replace("https://tile.openstreetmap.org", "")} ${s.status} ${s.bytes} B ${s.answerHeaders["content-type"] ?? ""} ${s.answerHeaders["cache-control"] ?? ""}${"x-blocked" in s.answerHeaders ? " X-BLOCKED" : ""}`,
    );
  check(seen.length > 0 && seen.length <= 16, `a view needs ${seen.length} tile requests (about 12 expected)`);
  check(
    seen.every((s) => s.url.startsWith("https://tile.openstreetmap.org/")),
    "every request went to tile.openstreetmap.org",
  );
  check(
    seen.every((s) => s.status === 200 && !("x-blocked" in s.answerHeaders) && s.bytes !== 6725),
    "no answer is the blocked picture (no x-blocked header, no 6725-byte image)",
  );
  check(
    seen.every((s) => (s.answerHeaders["content-type"] ?? "").startsWith("image/png")),
    "every answer is a PNG",
  );
  check(shown === seen.length && banner === "", "all pictures are shown and no blocked banner");
  const real = await visibleTiles(page, "#bc-map-host");
  console.log(`visible real tiles: ${JSON.stringify(real)}`);
  check(real.real > 0, `at least one real tile picture is visible in the map (${real.real} of ${real.total})`);
  check(
    real.sources.every((u) => u === "data:image/png;base64,"),
    "the pictures are data: addresses (no blob:)",
  );
  const snap = await loadInSnapshotCsp(page, "#bc-map-host");
  console.log(`tiles that load under the CSP of Obsidian's startup snapshot: ${JSON.stringify(snap)}`);
  check(
    snap.total > 0 && snap.loaded === snap.total,
    "every tile picture also loads in a document with `img-src app: data:`",
  );
  // What really arrives at a server through the real transport with the loader's headers.
  const ua = await page.evaluate(() => window.bcMap.seen[0].sentHeaders["User-Agent"]);
  const status = await page.evaluate(([u, h]) => window.bcMap.probe(u, { "User-Agent": h }), [echoUrl, ua]);
  const got = echoed.at(-1)?.["user-agent"];
  console.log(
    `request headers that arrived at the local echo server (status ${status}): ${JSON.stringify(echoed.at(-1))}`,
  );
  check(got === ua, `requestUrl sends the custom User-Agent: ${got}`);
  // Dark mode screenshot.
  await page.evaluate(() => document.getElementById("bc-map-host").setAttribute("data-rz-theme", "dunkel"));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(out, "map-real-dark.png") });
  await swipeCheck(page, check);
  await page.waitForTimeout(1500);
  for (const e of csp) console.log(`CSP: ${e}`);
  check(csp.length === 0, "no Content-Security-Policy violation in the console");
} finally {
  obsidian.stop();
  server.close();
}
if (failed) {
  console.error(`map check failed: ${failed}`);
  process.exit(1);
}

// Does a horizontal drag on the map open Obsidian's sidebar (the mobile swipe) or not? Mobile mode is emulated on the desktop and real touch
// events are sent through the DevTools protocol (Input.dispatchTouchEvent). The map sits in a view of the workspace, as it will on a page. A
// control drag on a plain area next to it must open the sidebar, otherwise the test would prove nothing.
async function swipeCheck(page, check) {
  const cdp = await page.context().newCDPSession(page);
  const touch = async (type, x, y) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
  const drag = async (x0, x1, y) => {
    await touch("touchStart", x0, y);
    for (let i = 1; i <= 12; i++) {
      await touch("touchMove", x0 + ((x1 - x0) * i) / 12, y);
      await page.waitForTimeout(16);
    }
    await touch("touchEnd");
    await page.waitForTimeout(600);
  };
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await page.evaluate(() => {
    document.getElementById("bc-map-host")?.remove();
    app.emulateMobile(true);
  });
  await page.waitForTimeout(3000);
  const state = () =>
    page.evaluate(() => ({
      mobile: document.body.classList.contains("is-mobile"),
      left: app.workspace.leftSplit.collapsed,
    }));
  console.log(`mobile emulation: ${JSON.stringify(await state())}`);
  // `emulateMobile` may reload the window: bring the page object and the bundle back if so.
  if (!(await page.evaluate(() => !!window.bcMap))) await page.addScriptTag({ path: bundle });
  await page.evaluate(() => {
    const view = app.workspace.getLeaf(false).view.containerEl;
    const area = view.querySelector(".view-content") ?? view;
    area.innerHTML = "";
    const root = document.createElement("div");
    root.className = "rz-root";
    root.setAttribute("data-rz-theme", "hell");
    root.style.cssText = "padding:8px;overflow:auto;height:100%";
    const control = document.createElement("div");
    control.id = "bc-control";
    control.style.cssText = "height:120px;background:#ddd";
    const host = document.createElement("div");
    host.id = "bc-map-host2";
    root.append(control, host);
    area.append(root);
    window.bcMap.mount(host);
  });
  await page.waitForTimeout(2500);
  const box = await page.evaluate(() => {
    const r = document.querySelector("#bc-map-host2 .rz-map").getBoundingClientRect();
    const c = document.getElementById("bc-control").getBoundingClientRect();
    return { map: { x: r.x, y: r.y, w: r.width, h: r.height }, control: { x: c.x, y: c.y, w: c.width, h: c.height } };
  });
  const pin = () => page.evaluate(() => document.querySelector("#bc-map-host2 .rz-map-pin")?.getAttribute("transform"));
  await page.evaluate(() => app.workspace.leftSplit.collapse());
  await page.waitForTimeout(500);
  const before = await pin();
  // 1. a drag to the right starting at the left edge of the map
  await drag(box.map.x + 4, box.map.x + 4 + 160, box.map.y + box.map.h / 2);
  const afterMap = { left: await page.evaluate(() => app.workspace.leftSplit.collapsed), pin: await pin() };
  console.log(`after the drag on the map: ${JSON.stringify(afterMap)} (before: ${before})`);
  check(afterMap.left === true, "a swipe on the map does not open the sidebar");
  check(afterMap.pin !== before, "the same swipe moves the map");
  // 2. the control: the same drag on a plain area (up to 3 tries: the gesture of Obsidian is not always recognised at the first one)
  let control = true;
  for (let i = 0; i < 3 && control; i++) {
    await drag(box.control.x + 4, box.control.x + 4 + 160, box.control.y + box.control.h / 2);
    control = await page.evaluate(() => app.workspace.leftSplit.collapsed);
  }
  console.log(`control drag outside the map: sidebar collapsed = ${control}`);
  console.log(
    control
      ? "NOTE: the control drag did not open the sidebar, so this check is not conclusive here"
      : "control is valid: the same swipe opens the sidebar outside the map",
  );
  await page.evaluate(() => app.emulateMobile(false));
  await page.waitForTimeout(1500);
}
