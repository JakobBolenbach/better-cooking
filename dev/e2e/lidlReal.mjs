// `pnpm e2e:lidl`: one real Lidl run in real Obsidian against the live sites: "Find stores" for a town you name (only Lidl ticked), the store added to the throwaway
// vault, then the user's tap on "Fetch the Lidl flyer" with its confirmation, the download of the PDF (about 70 MB) and its reading with Obsidian's own
// pdf.js. Prints the download time, the reading time, the rows kept and dropped, the peak memory of Obsidian's processes (RSS from /proc) and writes
// screenshots of the question, the progress, the summary and the shopping plan with Lidl rows to dev/e2e/.run/lidl. Local dev tool, not part of CI and not part
// of `pnpm e2e`; it downloads the flyer once per run. Env: BC_E2E_PORT (default 9418), UI_LANG, HEADLESS=0, SKIP_BUILD=1, TOWN (required: the town to search stores in, e.g. one in the offer region you want to check), LIMIT_S (default 400).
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
const town = process.env.TOWN;
if (!town) {
  console.error("Set TOWN to the town the store search starts from (no default).");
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
    plugin.storeFinder.transport = transport;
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
  // 1. find the store (only Lidl ticked)
  await view.locator('[data-add="find"]').click();
  await view.locator("#rz-fi-ort").fill(town);
  for (const label of await view.locator("fieldset.rz-sp-laeden label").allTextContents())
    if (label.trim() !== "Lidl")
      await view.locator("fieldset.rz-sp-laeden label", { hasText: label.trim() }).locator("input").uncheck();
  await view.locator("form.rz-fi-suche button[type=submit]").click();
  const t0 = Date.now();
  while (Date.now() - t0 < 120_000 && (await view.locator("form.rz-fi-suche button[type=submit][disabled]").count()))
    await page.waitForTimeout(500);
  await page.waitForTimeout(500);
  const found = await view.locator(".rz-fi-kette").evaluateAll((els) =>
    els.map((e) => ({
      chain: e.getAttribute("aria-label"),
      rows: [...e.querySelectorAll(".rz-fi-zeile")].map((r) => r.textContent),
    })),
  );
  console.log("FOUND:", JSON.stringify(found));
  await shot("1-found");
  await view.locator('.rz-fi-kette[aria-label="Lidl"] button').first().click();
  await page.waitForTimeout(800);
  const stores = fs.readFileSync(path.join(vault, de ? "Läden.md" : "Stores.md"), "utf8");
  console.log("STORES NOTE:\n" + stores);
  // 2. the question, with the size
  const button = view.getByRole("button", { name: /^(Fetch the Lidl flyer|Lidl-Prospekt holen)/ });
  await button.scrollIntoViewIfNeeded();
  await shot("2-button");
  await button.click();
  await page.waitForTimeout(500);
  await shot("3-question");
  const question = await view.locator("#rz-gross-titel").locator("..").textContent();
  console.log("QUESTION:", question?.replace(/\s+/g, " ").trim());
  Object.assign(baseline, memory());
  console.log(
    "MEMORY before (MB):",
    JSON.stringify({ renderer: Math.round(baseline.renderer), total: Math.round(baseline.total) }),
  );
  startSampling();
  await view.getByRole("button", { name: /^(Yes, download the flyer|Ja, Prospekt laden)/ }).click();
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
  // 4. a second tap reads nothing again
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "stores" }), ID);
  await page.waitForTimeout(1500);
  const before = await page.evaluate(() => window.__asked.filter((r) => r.binary).length);
  await view.getByRole("button", { name: /^(Fetch the Lidl flyer|Lidl-Prospekt holen)/ }).click();
  await view.getByRole("button", { name: /^(Yes, download the flyer|Ja, Prospekt laden)/ }).click();
  await view.locator(".rz-holen-ergebnis").first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1000);
  const after = await page.evaluate(() => window.__asked.filter((r) => r.binary).length);
  const second = await view.locator(".rz-holen-ergebnis").first().textContent();
  console.log("SECOND RUN:", second, "| downloads before/after:", before, after);
  // 5. "Read the flyer again" (large and force) loads it anew, after the same question
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "stores" }), ID);
  await page.waitForTimeout(1500);
  const again = view.getByRole("button", { name: /^(Read the flyer again|Prospekt neu laden)/ });
  await again.waitFor({ timeout: 10_000 });
  await again.click();
  await view.getByRole("button", { name: /^(Yes, download the flyer|Ja, Prospekt laden)/ }).click();
  await view.locator(".rz-holen-ergebnis").first().waitFor({ timeout: limit });
  await page.waitForTimeout(1000);
  const third = await page.evaluate(() => window.__asked.filter((r) => r.binary).length);
  console.log(
    "READ AGAIN: downloads",
    after,
    "->",
    third,
    "|",
    await view.locator(".rz-holen-ergebnis").first().textContent(),
  );
  if (third !== after + 1) {
    console.error("read again did not download the flyer anew");
    failed = 1;
  }
  fs.writeFileSync(
    path.join(out, "result.json"),
    JSON.stringify(
      { found, summary, timing, mem, asked, noteHeader: header, offerRows: offerRows.length, planText, errors },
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
