// `pnpm e2e:near`: "Where do you shop?" in real Obsidian against the live services: the place is looked up with Photon (picked from the candidates), the radius
// chip is tapped, the notice of the first search is confirmed, the radius search runs for every chain, then the map is shown (live OpenStreetMap tiles) and one stop is
// switched by a tap on its pin. Prints the counts per chain, the merge counts, the stops per chain, the requests per host and what the note holds; screenshots (desktop
// and phone, light and dark, and the overflow guard of `pnpm e2e` at 390 px) and result.json go to dev/e2e/.run/near. Local dev tool, not part of CI and not part of
// `pnpm e2e`. It sends about 25 requests to the chains' hosts, Photon and Overpass, and a dozen tile requests, once. Env: BC_E2E_PORT (default 9451), UI_LANG (default de), HEADLESS=0,
// SKIP_BUILD=1, NEAR_PLACE (default "50667 Köln"), NEAR_RADIUS (default 15), CHAIN_TIMEOUT_S (default 300). It touches nothing outside dev/e2e/.run.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { ensureObsidian, setupVault, startObsidian } from "./obsidian.mjs";
import { sidewaysOverflow } from "./overflow.mjs";
import { isCspViolation, loadInSnapshotCsp, visibleTiles } from "./tileCheck.mjs";
import { ready, waitForPlugin } from "./shoot.mjs";

const repo = path.resolve(import.meta.dirname, "..", "..");
const runDir = path.join(import.meta.dirname, ".run");
const out = path.join(runDir, "near");
const port = Number(process.env.BC_E2E_PORT ?? 9451);
const lang = process.env.UI_LANG ?? "de";
const placeText = process.env.NEAR_PLACE ?? "50667 Köln";
const radius = Number(process.env.NEAR_RADIUS ?? 15);
const ID = "better-cooking";
const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';
const de = lang === "de";

if (process.env.SKIP_BUILD !== "1") {
  const build = spawnSync("pnpm", ["build"], { cwd: repo, stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);
}
const appDir = await ensureObsidian();
const { vault, userdata } = setupVault(repo, runDir, lang);
const notePath = path.join(vault, de ? "Läden.md" : "Stores.md");
fs.writeFileSync(notePath, `# ${de ? "Läden" : "Stores"}\n`);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const obsidian = await startObsidian({
  appDir,
  userdata,
  port,
  logFile: path.join(runDir, "obsidian-near.log"),
  headless: process.env.HEADLESS !== "0",
});
console.log(`obsidian pid ${obsidian.pid}`);
process.on("SIGINT", () => (obsidian.stop(), process.exit(130)));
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
  const errors = [];
  page.on("console", (m) => (m.type() === "error" || isCspViolation(m.text())) && errors.push(m.text()));
  await ready(page, lang);
  await waitForPlugin(page, "start");
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.evaluate(() => app.changeTheme("moonstone"));
  await page.evaluate(() => {
    app.workspace.leftSplit?.collapse?.();
    app.workspace.rightSplit?.collapse?.();
  });
  // Log every address the services ask: the transports do what the real ones do (Overpass gets the plugin's User-Agent) after logging.
  await page.evaluate((id) => {
    const log = (window.__asked = []);
    const plugin = app.plugins.plugins[id];
    const version = plugin.manifest.version;
    const make = (ua) => async (url) => {
      log.push({ url, at: Date.now() });
      const headers = ua && new URL(url).hostname === "overpass-api.de" ? { "User-Agent": ua } : {};
      const r = await requestUrl({ url, method: "GET", headers, throw: false });
      const out = {};
      for (const [k, v] of Object.entries(r.headers ?? {})) out[k.toLowerCase()] = String(v);
      let text = "";
      try {
        text = r.text;
      } catch {
        /* not text */
      }
      return { status: r.status, text, headers: out, bytes: r.arrayBuffer?.byteLength ?? 0 };
    };
    plugin.radius.host.transport = make();
    plugin.radius.host.geoTransport = make(
      `BetterCooking/${version} (Obsidian plugin; +https://github.com/JakobBolenbach/better-cooking)`,
    );
  }, ID);
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "stores" }), ID);
  await page.waitForSelector(VIEW, { state: "visible" });
  await page.waitForSelector("[data-near]", { timeout: 15000 });
  await page.waitForTimeout(1000);
  const shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`) });
  const view = page.locator(VIEW);
  const asked = () =>
    page.evaluate(() => {
      const by = {};
      for (const { url } of window.__asked ?? []) by[new URL(url).hostname] = (by[new URL(url).hostname] ?? 0) + 1;
      return { total: (window.__asked ?? []).length, by };
    });
  await shot("1-empty-hint");
  check((await view.locator("[data-needs-input]").count()) === 1, "the hint is shown for an empty Stores note");
  check((await asked()).total === 0, "nothing was asked on opening the page");

  // 1. the place
  await view.locator("#rz-near-ort").fill(placeText);
  check((await asked()).total === 0, "nothing was asked before the tap on Look up place");
  await view.locator("form.rz-near-ort button[type=submit]").click();
  await view.locator("[data-candidate]").first().waitFor({ timeout: 60_000 });
  const candidates = await view.locator("[data-candidate]").allTextContents();
  console.log("CANDIDATES:", JSON.stringify(candidates));
  await shot("2-candidates");
  const geoAsked = await asked();
  check(
    Object.keys(geoAsked.by).every((h) => h === "photon.komoot.io"),
    `the lookup asked only Photon: ${JSON.stringify(geoAsked.by)}`,
  );
  await view.locator("[data-candidate]").first().click();
  await view.locator('[data-place="set"]').waitFor({ timeout: 15_000 });
  await view.locator(`[data-radius="${radius}"]`).click();
  await page.waitForTimeout(800);
  const afterPlace = fs.readFileSync(notePath, "utf8");
  console.log("NOTE after place and radius:\n" + afterPlace);
  check(
    /place-coordinates|ort-koordinaten/.test(afterPlace) && new RegExp(`(radius|umkreis): ${radius}`).test(afterPlace),
    "place, coordinates and radius are in the front matter",
  );
  check((await view.locator("[data-needs-input]").count()) === 0, "the hint is gone once the place is set");
  await shot("3-place-picked");

  // 2. the search: the notice first, then every chain
  const before = await asked();
  await view.locator("[data-near-search]").click();
  await view.locator("[data-near-notice]").waitFor({ timeout: 10_000 });
  check((await asked()).total === before.total, "the notice of the first search is shown before any request");
  await shot("4-notice");
  await view.locator("[data-near-yes]").click();
  await page.waitForTimeout(3000);
  await shot("5-progress");
  const limit = Number(process.env.CHAIN_TIMEOUT_S ?? 300) * 1000;
  const t0 = Date.now();
  while (Date.now() - t0 < limit && !(await view.locator("[data-near-result]").count()))
    await page.waitForTimeout(1000);
  await page.waitForTimeout(800);
  const reports = await view.locator("[data-near-result] [data-chain]").evaluateAll((els) =>
    els.map((e) => ({
      chain: e.getAttribute("data-chain"),
      status: e.getAttribute("data-status"),
      text: e.textContent?.replace(/\s+/g, " ").trim(),
    })),
  );
  console.log("RESULT PER CHAIN:\n" + reports.map((r) => `  ${r.chain} [${r.status}] ${r.text}`).join("\n"));
  const merge = await view
    .locator("[data-near-merge]")
    .textContent()
    .catch(() => null);
  console.log("MERGE:", merge);
  const stopsPerChain = await view.locator(".rz-near-kette").evaluateAll((els) =>
    els.map((e) => ({
      chain: e.getAttribute("aria-label"),
      stops: e.querySelectorAll("li").length,
      outside: e.querySelectorAll(".rz-near-marke-warn").length,
    })),
  );
  console.log("STOPS PER CHAIN:", JSON.stringify(stopsPerChain));
  const requests = await asked();
  console.log("REQUESTS:", JSON.stringify(requests));
  check(reports.length >= 5, `the result lists the chains (${reports.length})`);
  check(stopsPerChain.length > 0, "the stops list has stops");
  check(!(await view.locator("[data-near-search][disabled]").count()), "the search button is free again");
  await view.locator("[data-near-result]").scrollIntoViewIfNeeded();
  await shot("6-results");
  const note = fs.readFileSync(notePath, "utf8");
  console.log("NOTE after the search:\n" + note);
  check(/(Filialen|Branches)/.test(note), "the stops table was written");
  const unknownHost = Object.keys(requests.by).filter(
    (h) => !/penny|aldi|kaufland|lidl|globus|fristo|photon|overpass/.test(h),
  );
  check(unknownHost.length === 0, `only the known hosts were asked: ${JSON.stringify(Object.keys(requests.by))}`);

  // 3. the stops list and the map
  await view.locator("[data-near-stops]").scrollIntoViewIfNeeded();
  await shot("7-stops");
  const tilesBefore = await page.evaluate(
    () => performance.getEntriesByType("resource").filter((r) => r.name.includes("tile.openstreetmap.org")).length,
  );
  check(tilesBefore === 0, "no tile was asked before Show map");
  await view.locator("[data-map-show]").click();
  await view.locator(".rz-map-pin").first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(8000);
  const tiles = await view
    .locator(".rz-map-kacheln img")
    .evaluateAll((els) => els.filter((i) => i.complete && i.naturalWidth > 0).length);
  const banner = await view
    .locator(".rz-map-hinweis")
    .textContent()
    .catch(() => "");
  console.log(
    `map: ${tiles} tile pictures shown, banner: ${JSON.stringify(banner)}, pins: ${await view.locator(".rz-map-pin").count()}`,
  );
  check(tiles > 0 && !banner, "the map shows live tiles and no blocked banner");
  const real = await visibleTiles(page, VIEW);
  const snap = await loadInSnapshotCsp(page, VIEW);
  console.log(
    `map: real visible tiles ${JSON.stringify(real)}, under the CSP of the start-up snapshot ${JSON.stringify(snap)}`,
  );
  check(real.real > 0, "at least one real tile picture is visible in the map");
  check(snap.total > 0 && snap.loaded === snap.total, "every tile picture loads under `img-src app: data:`");
  check(
    real.sources.length > 0 && real.sources.every((u) => u === "data:image/png;base64,"),
    "every visible tile source is a data: address (no blob:)",
  );
  await view.locator(".rz-map").scrollIntoViewIfNeeded();
  await shot("8-map");
  const pin = view.locator(".rz-map-pin").first();
  const id = await pin.getAttribute("data-stop");
  const stateBefore = await pin.getAttribute("aria-pressed");
  const noteBefore = fs.readFileSync(notePath, "utf8");
  // The pins of 30 stores overlap in the first view, so a mouse click at the centre may hit a neighbour: the click event goes to this very pin.
  await pin.dispatchEvent("click");
  await page.waitForTimeout(2000);
  const noteAfter = fs.readFileSync(notePath, "utf8");
  const changed = noteBefore.split("\n").filter((l, i) => l !== noteAfter.split("\n")[i]);
  console.log(
    `tap on pin ${id}: aria-pressed ${stateBefore} -> ${await view.locator(".rz-map-pin").first().getAttribute("aria-pressed")}; changed line(s):\n  ${changed.join("\n  ")}`,
  );
  check(
    noteAfter !== noteBefore && changed.length === 1,
    "a tap on a pin changed exactly one line (the Use cell of that stop)",
  );
  await shot("9-map-toggled");

  // 4. phone width and dark, with the overflow guard of `pnpm e2e`
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(1000);
  const wide = await page.evaluate(sidewaysOverflow, VIEW);
  check(!wide, `390 px: the page does not scroll sideways${wide ? ` (${wide})` : ""}`);
  await view.locator(".rz-map").scrollIntoViewIfNeeded();
  await shot("10-map-390");
  await view.locator("[data-near-result]").scrollIntoViewIfNeeded();
  await shot("11-results-390");
  await page.evaluate(() => app.changeTheme("obsidian"));
  await page.waitForFunction(() => document.body.classList.contains("theme-dark"));
  await page.evaluate(() => app.workspace.trigger("css-change"));
  await page.waitForTimeout(1500);
  await view.locator("[data-near-stops]").scrollIntoViewIfNeeded();
  await shot("12-stops-dark-390");
  await view.locator(".rz-map").scrollIntoViewIfNeeded();
  await shot("13-map-dark-390");
  fs.writeFileSync(
    path.join(out, "result.json"),
    JSON.stringify({ candidates, reports, merge, stopsPerChain, requests, tiles, banner, errors }, null, 2),
  );
  const bad = errors.filter((e) => !/favicon|DevTools/.test(e));
  failed += bad.length;
  for (const e of bad) console.error("console error:", e);
  await browser.close();
} finally {
  obsidian.stop();
}
process.exit(failed ? 1 : 0);
