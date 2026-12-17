// `pnpm e2e:lidl`: one real Lidl run in real Obsidian against the live sites: a Lidl store section (the market you name) written into the throwaway
// vault (the page has no per-market search any more, see `pnpm e2e:near`), then the user's tap on "Fetch prices" (Lidl comes with the normal fetch since #676: no own button, no question), the download of the PDF (about 70 MB) and its reading with Obsidian's own
// pdf.js. Prints the download time, the reading time, the rows kept and dropped, the peak memory of Obsidian's processes (RSS from /proc) and writes
// screenshots of the first-run notice, the progress, the summary and the shopping plan with Lidl rows to dev/e2e/.run/lidl. Local dev tool, not part of CI and not part
// of `pnpm e2e`; it downloads the flyer once per run. Env: BC_E2E_PORT (default 9418), UI_LANG, HEADLESS=0, SKIP_BUILD=1, LIDL_MARKET (required: the market line of the store, e.g. `DE12345 · Lidl, Beispielweg 1, 12345 Ort`, in the offer region you want to check; its id is in the stops table of a store search), LIMIT_S (default 400).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { ensureObsidian, setupVault, startObsidian } from "./obsidian.mjs";
import { ready, waitForPlugin } from "./shoot.mjs";

const repo = path.resolve(import.meta.dirname, "..", "..");
const runDir = path.join(import.meta.dirname, ".run");
const out = path.join(runDir, "lidl");
const port = Number(process.env.BC_E2E_PORT ?? 9418);
const lang = process.env.UI_LANG ?? "en";
const market = process.env.LIDL_MARKET;
if (!market) {
  console.error("Set LIDL_MARKET to the market line of the Lidl store (no default).");
  process.exit(2);
}
const limit = Number(process.env.LIMIT_S ?? 400) * 1000;
const ID = "better-cooking";
const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';

if (process.env.SKIP_BUILD !== "1") {
  const build = spawnSync("pnpm", ["build"], { cwd: repo, stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);
}
const appDir = await ensureObsidian();
const { vault, userdata } = setupVault(repo, runDir, lang);
const de = lang === "de";
const LIST = `# ${de ? "Einkaufsliste" : "Shopping list"}\n\n- [ ] 1 kg Orangen\n- [ ] 1 Bund Lauchzwiebeln\n- [ ] 600 g Hähnchenbrustfilet\n- [ ] 500 g Gouda\n- [ ] 500 ml Olivenöl\n- [ ] 1 Römersalat\n`;
fs.writeFileSync(path.join(vault, de ? "Läden.md" : "Stores.md"), `# ${de ? "Läden" : "Stores"}\n`);
fs.writeFileSync(path.join(vault, de ? "Einkaufsliste.md" : "Shopping list.md"), LIST);
fs.rmSync(path.join(vault, de ? "Preise" : "Prices"), { recursive: true, force: true });
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const obsidian = await startObsidian({
  appDir,
  userdata,
  port,
  logFile: path.join(runDir, "obsidian-lidl.log"),
  headless: process.env.HEADLESS !== "0",
});
console.log(`obsidian pid ${obsidian.pid}`);
process.on("SIGINT", () => (obsidian.stop(), process.exit(130)));

/** RSS in MB of the processes that belong to this run's Obsidian (they carry its user-data dir), by type. */
function memory() {
  const ps = spawnSync("ps", ["-eo", "pid=,rss=,args="], { encoding: "utf8" }).stdout.split("\n");
  const by = { renderer: 0, gpu: 0, utility: 0, browser: 0, other: 0 };
  for (const line of ps) {
    if (!line.includes(userdata)) continue;
    const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    if (!m) continue;
    const type = /--type=(\w+(?:-\w+)?)/.exec(m[3])?.[1];
    const key =
      type === "renderer"
        ? "renderer"
        : type === "gpu-process"
          ? "gpu"
          : type === "utility"
            ? "utility"
            : type
              ? "other"
              : "browser";
    by[key] += Number(m[2]) / 1024;
  }
  return { ...by, total: Object.values(by).reduce((a, b) => a + b, 0) };
}
const peak = { renderer: 0, total: 0 };
const baseline = { renderer: 0, total: 0 };
let sampling = null;
const startSampling = () => {
  sampling = setInterval(() => {
    const m = memory();
    peak.renderer = Math.max(peak.renderer, m.renderer);
    peak.total = Math.max(peak.total, m.total);
  }, 250);
};

let failed = 0;
try {
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const page = browser
    .contexts()
    .flatMap((c) => c.pages())
    .find((p) => p.url().startsWith("app://obsidian.md"));
  if (!page) throw new Error("no Obsidian window");
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await ready(page, lang);
  await waitForPlugin(page, "start");
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.evaluate(() => app.changeTheme("moonstone"));
  await page.evaluate(() => {
    app.workspace.leftSplit?.collapse?.();
    app.workspace.rightSplit?.collapse?.();
  });
  // Log every request address (the text ones and the one big download) and time the steps of the run.
  await page.evaluate((id) => {
    const log = (window.__asked = []);
    window.__steps = [];
    const plugin = app.plugins.plugins[id];
    const headersOf = (r) => {
      const headers = {};
      for (const [k, v] of Object.entries(r.headers ?? {})) headers[k.toLowerCase()] = String(v);
      return headers;
    };
    const transport = async (url) => {
      log.push({ url, at: Date.now() });
      const r = await requestUrl({ url, method: "GET", throw: false });
      let text = "";
      try {
        text = r.text;
      } catch {
        /* not text */
      }
      return { status: r.status, text, headers: headersOf(r), bytes: r.arrayBuffer?.byteLength ?? 0 };
    };
    const binaryTransport = async (url) => {
      const t0 = Date.now();
      log.push({ url, at: t0, binary: true });
      const r = await requestUrl({ url, method: "GET", throw: false });
      const data = r.arrayBuffer;
      window.__download = { ms: Date.now() - t0, bytes: data.byteLength, status: r.status };
      return { status: r.status, headers: headersOf(r), data, bytes: data.byteLength };
    };
    plugin.priceFetch.host.transport = transport;
    plugin.priceFetch.host.binaryTransport = binaryTransport;
    plugin.priceFetch.subscribe(() => {
      for (const s of plugin.priceFetch.state().stores) {
        const last = window.__steps.filter((x) => x.id === s.id).pop();
        if (!last || last.step !== s.step)
          window.__steps.push({ id: s.id, name: s.name, step: s.step, at: Date.now() });
      }
    });
  }, ID);
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "stores" }), ID);
  await page.waitForSelector(VIEW, { state: "visible" });
  await page.waitForTimeout(1500);
  const shot = async (name) => page.screenshot({ path: path.join(out, `${name}.png`) });
  const view = page.locator(VIEW);
  // 1. the store: a section with the market, written into the Stores note
  await page.evaluate(
    async ({ de, market }) => {
      const f = app.vault.getMarkdownFiles().find((x) => x.path === (de ? "Läden.md" : "Stores.md"));
      await app.vault.modify(
        f,
        `# ${de ? "Läden" : "Stores"}\n\n## Lidl\n- Chain: lidl\n- Market: ${market}\n- Prices: [[Prices/Lidl]]\n`,
      );
    },
    { de, market },
  );
  await page.waitForTimeout(1500);
  await shot("1-found");
  const stores = fs.readFileSync(path.join(vault, de ? "Läden.md" : "Stores.md"), "utf8");
  console.log("STORES NOTE:\n" + stores);
  // 2. the normal button; the first-run notice (it names the size of the flyer) is confirmed, then the run reads the flyer without a question
  const button = view.getByRole("button", { name: /^(Fetch prices|Preise holen)$/ });
  await button.scrollIntoViewIfNeeded();
  await shot("2-button");
  await button.click();
  const confirm = view.getByRole("button", { name: /^(Got it, fetch prices|Verstanden, Preise holen)/ });
  await confirm.waitFor({ timeout: 10_000 });
  await shot("3-notice");
  const notice = await view.locator("[data-lidl-size]").textContent();
  console.log("NOTICE (Lidl):", notice?.replace(/\s+/g, " ").trim());
  Object.assign(baseline, memory());
  console.log(
    "MEMORY before (MB):",
    JSON.stringify({ renderer: Math.round(baseline.renderer), total: Math.round(baseline.total) }),
  );
  startSampling();
  await confirm.click();
  const t1 = Date.now();
  let shots = 0;
  while (Date.now() - t1 < limit && !(await view.locator(".rz-holen-ergebnis").count())) {
    if (shots < 3 && Date.now() - t1 > 3000 * (shots + 1)) await shot(`4-progress-${shots++}`);
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(1500);
  clearInterval(sampling);
  const summary = await view
    .locator(".rz-holen-ergebnis")
    .first()
    .textContent()
    .catch(() => null);
  console.log("SUMMARY:", summary);
  const steps = await page.evaluate(() => window.__steps);
  const download = await page.evaluate(() => window.__download);
  const at = (step) => steps.find((s) => s.step === step)?.at;
  const timing = {
    downloadMs: download?.ms,
    downloadBytes: download?.bytes,
    flyerStepToReadingMs: at("reading") && at("flyer") ? at("reading") - at("flyer") : null,
    readingToDoneMs: at("done") && at("reading") ? at("done") - at("reading") : null,
    runMs: at("done") && at("waiting") ? at("done") - at("waiting") : null,
  };
  console.log("TIMING:", JSON.stringify(timing));
  const mem = {
    baselineRendererMB: Math.round(baseline.renderer),
    peakRendererMB: Math.round(peak.renderer),
    baselineTotalMB: Math.round(baseline.total),
    peakTotalMB: Math.round(peak.total),
  };
  console.log("MEMORY (MB):", JSON.stringify(mem));
  const asked = await page.evaluate(() =>
    window.__asked.map((r) => ({ url: r.url.replace(/\?.*/, "?…"), binary: !!r.binary })),
  );
  console.log("REQUESTS:", JSON.stringify(asked));
  await shot("5-summary-1400");
  const note = await page.evaluate(async () => {
    const f = app.vault.getMarkdownFiles().find((x) => /^(Prices|Preise)\/Lidl/.test(x.path));
    return f ? { path: f.path, text: await app.vault.read(f) } : null;
  });
  const header = note?.text.split("---")[1] ?? "";
  console.log("NOTE HEADER:\n" + header);
  const offerRows = (note?.text.match(/^\| .* \|$/gm) ?? []).filter((l) => !/^\| (Product|Produkt|---)/.test(l));
  console.log("NOTE OFFER ROWS:", offerRows.length);
  console.log(offerRows.slice(0, 12).join("\n"));
  // 3. the shopping plan with Lidl rows
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "shopPlan" }), ID);
  await page.waitForTimeout(2500);
  await shot("6-plan-1400");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800);
  await shot("7-plan-390");
  const planText = await page.locator(VIEW).first().textContent();
  console.log("PLAN TEXT:", planText?.replace(/\s+/g, " ").slice(0, 900));
  // 4. a second tap the same day makes no second download (a file that arrived is not loaded twice in a day, and this week's flyer is read)
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "stores" }), ID);
  await page.waitForTimeout(1500);
  await view.getByRole("button", { name: /^(Fetch prices|Preise holen)$/ }).click();
  await page.waitForTimeout(8000);
  // "Fetch again" (the menu next to the button) does not download a flyer that was read either
  await view.locator(".rz-holen-mehr summary").click();
  await view.getByRole("button", { name: /^(Fetch again|Erneut holen)$/ }).click();
  await page.waitForTimeout(8000);
  const downloads = await page.evaluate(() => window.__asked.filter((r) => r.binary).length);
  console.log("AFTER THE SECOND TAP AND 'FETCH AGAIN': downloads", downloads);
  if (downloads !== 1) {
    console.error("expected exactly one download on the day of the read, also after a tap and 'Fetch again'");
    failed = 1;
  }
  fs.writeFileSync(
    path.join(out, "result.json"),
    JSON.stringify(
      { summary, timing, mem, asked, noteHeader: header, offerRows: offerRows.length, planText, errors },
      null,
      2,
    ),
  );
  const bad = errors.filter((e) => !/favicon|DevTools/.test(e));
  failed = Math.max(failed, bad.length);
  for (const e of bad) console.error("console error:", e);
  await browser.close();
} finally {
  if (sampling) clearInterval(sampling);
  obsidian.stop();
}
process.exit(failed ? 1 : 0);
