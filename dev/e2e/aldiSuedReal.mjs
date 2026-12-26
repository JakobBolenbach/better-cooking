// `pnpm e2e:aldi`: Aldi Süd against the live flyer site in a throwaway vault. A store section for Aldi Süd is written into the Stores note (the page
// has no per-market search any more, see `pnpm e2e:near`), then one real "Fetch prices" run reads the flyer and, for the list items, the products sitemap and product pages of www.aldi-sued.de. Counts (requests, offers, earlier prices, regular rows, preview rows) and screenshots go to dev/e2e/.run/aldi, and so do the flyer pages as served (flyer-N-STATUS.html) with their
// response headers (flyer-N-STATUS.headers.json); these stay local, dev/e2e/.run is not committed. Local dev
// tool, not part of CI and not part of `pnpm e2e`. Env: BC_E2E_PORT (default 9336), UI_LANG, HEADLESS=0, SKIP_BUILD=1, CHAIN_TIMEOUT_S (default 240).
// It touches nothing outside dev/e2e/.run.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright-core";
import { ensureObsidian, setupVault, startObsidian } from "./obsidian.mjs";
import { ready, waitForPlugin } from "./shoot.mjs";

const repo = path.resolve(import.meta.dirname, "..", "..");
const runDir = path.join(import.meta.dirname, ".run");
const out = path.join(runDir, "aldi");
const port = Number(process.env.BC_E2E_PORT ?? 9336);
const lang = process.env.UI_LANG ?? "de";
const ID = "better-cooking";
const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';

if (process.env.SKIP_BUILD !== "1") {
  const build = spawnSync("pnpm", ["build"], { cwd: repo, stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);
}
const appDir = await ensureObsidian();
const { vault, userdata } = setupVault(repo, runDir, lang);
const de = lang === "de";
const LIST = `# ${de ? "Einkaufsliste" : "Shopping list"}\n\n- [ ] 1 kg Clementinen\n- [ ] 1 kg Reis\n- [ ] 400 ml Ketchup\n- [ ] 500 g Hackfleisch\n- [ ] 1 l Milch\n`;
// The Stores note in the model of the stops table (ADR 0012 D4): a place (a town centre) and one row for the chain, `Use` = yes.
const KEYS = de ? ["ort", "ort-koordinaten", "umkreis"] : ["place", "place-coordinates", "radius"];
const HEAD = de
  ? "| Kette | Filiale | Adresse | Koordinaten | Id | Nutzen |"
  : "| Chain | Branch | Address | Coordinates | Id | Use |";
const STORES = `---\n${KEYS[0]}: Köln\n${KEYS[1]}: "50.94, 6.96"\n${KEYS[2]}: 15\n---\n# ${de ? "Läden" : "Stores"}\n\n## ${de ? "Filialen" : "Branches"}\n\n${HEAD}\n| --- | --- | --- | --- | --- | --- |\n| Aldi Süd | Aldi Süd |  |  |  | ${de ? "ja" : "yes"} |\n`;
fs.writeFileSync(path.join(vault, de ? "Läden.md" : "Stores.md"), STORES);
fs.writeFileSync(path.join(vault, de ? "Einkaufsliste.md" : "Shopping list.md"), LIST);
fs.rmSync(path.join(vault, de ? "Preise" : "Prices"), { recursive: true, force: true });
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const obsidian = await startObsidian({
  appDir,
  userdata,
  port,
  logFile: path.join(runDir, "obsidian-aldi.log"),
  headless: process.env.HEADLESS !== "0",
});
console.log(`obsidian pid ${obsidian.pid}`);
process.on("SIGINT", () => (obsidian.stop(), process.exit(130)));
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${what}`);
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
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await ready(page, lang);
  await waitForPlugin(page, "start");
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.evaluate(() => app.changeTheme("moonstone"));
  await page.evaluate(() => {
    app.workspace.leftSplit?.collapse?.();
    app.workspace.rightSplit?.collapse?.();
  });
  await page.evaluate((id) => {
    const log = (window.__asked = []);
    const plugin = app.plugins.plugins[id];
    plugin.priceFetch.host.transport = async (url) => {
      const entry = { url, at: Date.now() };
      log.push(entry);
      const r = await requestUrl({ url, method: "GET", throw: false });
      entry.status = r.status;
      entry.bytes = r.arrayBuffer?.byteLength ?? 0;
      const headers = {};
      for (const [k, v] of Object.entries(r.headers ?? {})) headers[k.toLowerCase()] = String(v);
      entry.headers = headers;
      let text = "";
      try {
        text = r.text;
      } catch {
        /* not text */
      }
      // The flyer pages themselves are kept (in .run only): their slug and what they say about a region.
      if (/^https:\/\/prospekt\.aldi-sued\.de\/([a-z0-9-]+\/)?$/.test(url)) entry.page = text;
      return { status: r.status, text, headers, bytes: r.arrayBuffer?.byteLength ?? 0 };
    };
  }, ID);
  // The User-Agent that Obsidian's `requestUrl` (the plugin's transport) really sends: a local echo server answers with what it received.
  let sentAgent = null;
  const echo = http.createServer((req, res) => {
    sentAgent = req.headers["user-agent"] ?? null;
    res.end("ok");
  });
  await new Promise((resolve) => echo.listen(0, "127.0.0.1", resolve));
  const echoUrl = `http://127.0.0.1:${echo.address().port}/`;
  await page.evaluate((u) => requestUrl({ url: u, method: "GET", throw: false }), echoUrl);
  echo.close();
  console.log("USER-AGENT SENT BY requestUrl:", sentAgent);
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "stores" }), ID);
  await page.waitForSelector(VIEW, { state: "visible" });
  await page.waitForTimeout(1500);
  const shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`) });
  const view = page.locator(VIEW);
  await page.waitForTimeout(1500);
  await shot("2-added");
  console.log("STORES NOTE:\n" + fs.readFileSync(path.join(vault, de ? "Läden.md" : "Stores.md"), "utf8"));
  await view
    .getByRole("button", { name: /^(Fetch prices|Preise holen)$/ })
    .first()
    .click();
  await page.waitForTimeout(500);
  await view.getByRole("button", { name: /^(Got it, fetch prices|Verstanden, Preise holen)$/ }).click();
  const limit = Number(process.env.CHAIN_TIMEOUT_S ?? 240) * 1000;
  const t0 = Date.now();
  while (Date.now() - t0 < limit && !(await view.locator(".rz-holen-ergebnis").count()))
    await page.waitForTimeout(2000);
  await page.waitForTimeout(1500);
  const summary = await view
    .locator(".rz-holen-ergebnis")
    .first()
    .textContent()
    .catch(() => null);
  console.log("SUMMARY:", summary);
  await shot("3-summary");
  const asked = await page.evaluate(() => (window.__asked ?? []).map((r) => r.url));
  console.log("REQUESTS:", asked.length, "hosts:", [...new Set(asked.map((u) => new URL(u).hostname))].join(", "));
  const flyer = await page.evaluate(() =>
    (window.__asked ?? []).filter((r) => new URL(r.url).hostname === "prospekt.aldi-sued.de"),
  );
  console.log("FLYER ANSWERS:\n" + flyer.map((r) => `${r.status} ${r.bytes} ${new URL(r.url).pathname}`).join("\n"));
  flyer
    .filter((r) => r.page !== undefined)
    .forEach((r, i) => {
      fs.writeFileSync(path.join(out, `flyer-${i}-${r.status}.html`), r.page);
      fs.writeFileSync(path.join(out, `flyer-${i}-${r.status}.headers.json`), JSON.stringify(r.headers, null, 2));
    });
  const note = await page.evaluate(async () => {
    const f = app.vault.getMarkdownFiles().find((x) => /^(Prices|Preise)\/Aldi/.test(x.path));
    return f ? { path: f.path, text: await app.vault.read(f) } : null;
  });
  const rows = (note?.text ?? "").split("\n");
  const count = (pat) => rows.filter((r) => pat.test(r)).length;
  const stats = {
    note: note?.path,
    offerRows: count(/^\|.*\|\s*(Offer|Angebot)\s*\|/i),
    earlierRows: count(/\|\s*(Earlier|Früher|Vorher)\s*\|/i),
    regularRows: count(/\/produkt\//),
    bytes: note?.text.length,
  };
  console.log("NOTE STATS:", JSON.stringify(stats));
  console.log("NOTE HEAD:\n" + rows.slice(0, 30).join("\n"));
  check(!!note, "the prices note of Aldi Süd was written");
  const own = (u) => {
    const x = new URL(u);
    return (
      x.hostname === "prospekt.aldi-sued.de" ||
      (x.hostname === "www.aldi-sued.de" &&
        (x.pathname === "/sitemap_products.xml" || /^\/produkt\/[a-z0-9-]+$/.test(x.pathname)))
    );
  };
  check(asked.every(own), "only the flyer host, the products sitemap and product pages of www.aldi-sued.de were asked");
  const www = asked.filter((u) => new URL(u).hostname === "www.aldi-sued.de");
  const answers = await page.evaluate(() =>
    (window.__asked ?? [])
      .filter((r) => r.url.includes("www."))
      .map((r) => `${r.status} ${r.bytes} ${new URL(r.url).pathname.slice(0, 60)}`),
  );
  console.log("WWW ANSWERS:\n" + answers.join("\n"));
  console.log("WWW REQUESTS:", www.length, "of them product pages:", www.filter((u) => u.includes("/produkt/")).length);
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "shopPlan" }), ID);
  await page.waitForTimeout(2500);
  await shot("4-plan");
  fs.writeFileSync(
    path.join(out, "result.json"),
    JSON.stringify({ summary, stats, requests: asked.length, userAgent: sentAgent, errors }, null, 2),
  );
  const bad = errors.filter((e) => !/favicon|DevTools/.test(e));
  failed += bad.length;
  for (const e of bad) console.error("console error:", e);
  await browser.close();
} finally {
  obsidian.stop();
}
process.exit(failed ? 1 : 0);
