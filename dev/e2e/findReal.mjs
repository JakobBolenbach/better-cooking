// `pnpm e2e:find`: one real "Find stores" search (default 50667 Köln; FIND_QUERY) against the live sites, one market added per chain, then one real
// "Fetch prices" run (what a user does by tapping; the first-run notice is confirmed by this script). An empty Stores note and a short
// shopping list are written into the throwaway vault; screenshots and the counts per store go to dev/e2e/.run/find. Local dev tool, not part of CI and not part of `pnpm e2e`. Env: BC_E2E_PORT (default 9335), UI_LANG, HEADLESS=0, SKIP_BUILD=1,
// CHAIN_TIMEOUT_S (default 240), FIND_QUERY (the place searched, e.g. a postcode and town), FIND_CHAINS (names, comma separated: only these are ticked and added, e.g. "Fristo"),
// FIND_MARKET (a regular expression: the market to add instead of the first one), SHOP_LIST (items of the shopping list, separated by "|"). It touches nothing outside dev/e2e/.run.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { ensureObsidian, setupVault, startObsidian } from "./obsidian.mjs";
import { ready, waitForPlugin } from "./shoot.mjs";

const repo = path.resolve(import.meta.dirname, "..", "..");
const runDir = path.join(import.meta.dirname, ".run");
const out = path.join(runDir, "find");
const port = Number(process.env.BC_E2E_PORT ?? 9335);
const lang = process.env.UI_LANG ?? "en";
const ID = "better-cooking";
const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';

if (process.env.SKIP_BUILD !== "1") {
  const build = spawnSync("pnpm", ["build"], { cwd: repo, stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);
}
const appDir = await ensureObsidian();
const { vault, userdata } = setupVault(repo, runDir, lang);
const de = lang === "de";
const ITEMS = process.env.SHOP_LIST?.split("|").map((x) => x.trim()) ?? [
  "1 l Milch",
  "250 g Butter",
  "500 g Zwiebeln",
  "500 g Nudeln",
  "500 g Tomaten",
];
const LIST = `# ${de ? "Einkaufsliste" : "Shopping list"}\n\n${ITEMS.map((x) => `- [ ] ${x}\n`).join("")}`;
const onlyChains = process.env.FIND_CHAINS?.split(",").map((x) => x.trim().toLowerCase());
fs.writeFileSync(path.join(vault, de ? "Läden.md" : "Stores.md"), `# ${de ? "Läden" : "Stores"}\n`);
fs.writeFileSync(path.join(vault, de ? "Einkaufsliste.md" : "Shopping list.md"), LIST);
fs.rmSync(path.join(vault, de ? "Preise" : "Prices"), { recursive: true, force: true });
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const obsidian = await startObsidian({
  appDir,
  userdata,
  port,
  logFile: path.join(runDir, "obsidian-find.log"),
  headless: process.env.HEADLESS !== "0",
});
console.log(`obsidian pid ${obsidian.pid}`);
process.on("SIGINT", () => (obsidian.stop(), process.exit(130)));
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
  // Count what the plugin asks: both services get a transport that logs the address and then does what the real one does.
  const hasRequestUrl = await page.evaluate((id) => {
    if (typeof requestUrl !== "function") return false;
    const log = (window.__asked = []);
    const plugin = app.plugins.plugins[id];
    const transport = async (url) => {
      log.push({ url, at: Date.now() });
      const r = await requestUrl({ url, method: "GET", throw: false });
      const headers = {};
      for (const [k, v] of Object.entries(r.headers ?? {})) headers[k.toLowerCase()] = String(v);
      let text = "";
      try {
        text = r.text;
      } catch {
        /* not text */
      }
      return { status: r.status, text, headers, bytes: r.arrayBuffer?.byteLength ?? 0 };
    };
    plugin.priceFetch.host.transport = transport;
    plugin.storeFinder.transport = transport;
    return true;
  }, ID);
  console.log("request log:", hasRequestUrl);
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "stores" }), ID);
  await page.waitForSelector(VIEW, { state: "visible" });
  await page.waitForTimeout(1500);
  /** Switches to the dark theme and waits until it is really on: the body class, the view's own theme attribute, the end of the transition, and a dark background. */
  const dark = async () => {
    await page.evaluate(() => app.changeTheme("obsidian"));
    await page.waitForFunction(() => document.body.classList.contains("theme-dark"));
    // `changeTheme` alone does not make Obsidian fire "css-change", which is what the view re-renders on.
    await page.evaluate(() => app.workspace.trigger("css-change"));
    await page.waitForFunction(
      () => document.querySelector("[data-rz-theme]")?.getAttribute("data-rz-theme") === "dunkel",
    );
    await page.waitForTimeout(1500);
    const lum = await page.evaluate(() => {
      // The first background that is not transparent, from the view outwards.
      for (
        let el = document.querySelector('.workspace-leaf-content[data-type="rezepte-view"]');
        el;
        el = el.parentElement
      ) {
        const m = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?/.exec(getComputedStyle(el).backgroundColor);
        if (m && Number(m[4] ?? 1) > 0.5) return (Number(m[1]) + Number(m[2]) + Number(m[3])) / 3;
      }
      return 255;
    });
    console.log("dark page background (0-255):", Math.round(lum));
    if (lum > 90) throw new Error("the view is not dark after the theme switch");
  };
  const shot = async (name) => page.screenshot({ path: path.join(out, `${name}.png`) });
  const view = page.locator(VIEW);
  await shot("1-stores-empty");
  await view.locator('[data-add="find"]').click();
  await view.locator("#rz-fi-ort").fill(process.env.FIND_QUERY ?? "50667 Köln");
  if (onlyChains) {
    // Only the named chains stay ticked.
    for (const box of await view.locator(".rz-sp-laeden input[type=checkbox]").all()) {
      const name = ((await box.evaluate((e) => e.parentElement?.textContent)) ?? "").trim().toLowerCase();
      if ((await box.isChecked()) !== onlyChains.includes(name)) await box.click();
    }
  }
  await shot("2-find-form");
  await view.locator("form.rz-fi-suche button[type=submit]").click();
  await page.waitForTimeout(3000);
  await shot("3-find-progress");
  const limit = Number(process.env.CHAIN_TIMEOUT_S ?? 240) * 1000;
  const t0 = Date.now();
  while (Date.now() - t0 < limit && (await view.locator("form.rz-fi-suche button[type=submit][disabled]").count()))
    await page.waitForTimeout(1000);
  await page.waitForTimeout(500);
  const countAsked = () =>
    page.evaluate(() => {
      const by = {};
      for (const { url } of window.__asked ?? []) {
        const host = new URL(url).hostname;
        by[host] = (by[host] ?? 0) + 1;
      }
      return {
        total: (window.__asked ?? []).length,
        by,
        marketList: (window.__asked ?? []).filter((r) => r.url.endsWith("/.rest/market")).length,
      };
    });
  const afterSearch = await countAsked();
  console.log("REQUESTS after search:", JSON.stringify(afterSearch));
  const found = await view.locator(".rz-fi-kette").evaluateAll((els) =>
    els.map((e) => ({
      chain: e.getAttribute("aria-label"),
      rows: e.querySelectorAll(".rz-fi-zeile").length,
      text: e.querySelector("p")?.textContent ?? "",
    })),
  );
  console.log("FOUND:", JSON.stringify(found));
  await shot("4-find-results");
  for (const c of found.filter((x) => x.rows && (!onlyChains || onlyChains.includes(x.chain.toLowerCase())))) {
    const rows = view.locator(`.rz-fi-kette[aria-label="${c.chain}"] .rz-fi-zeile`);
    const want = process.env.FIND_MARKET ? rows.filter({ hasText: new RegExp(process.env.FIND_MARKET, "i") }) : rows;
    await want.first().locator("button").click();
    await page.waitForTimeout(700);
  }
  await shot("5-added");
  const stores = fs.readFileSync(path.join(vault, de ? "Läden.md" : "Stores.md"), "utf8");
  console.log("STORES NOTE:\n" + stores);
  await view
    .getByRole("button", { name: /^(Fetch prices|Preise holen)$/ })
    .first()
    .click();
  await page.waitForTimeout(500);
  await shot("6-notice");
  await view.getByRole("button", { name: /^(Got it, fetch prices|Verstanden, Preise holen)$/ }).click();
  await page.waitForTimeout(3000);
  await shot("7-progress");
  const t1 = Date.now();
  while (Date.now() - t1 < limit && !(await view.locator(".rz-holen-ergebnis").count()))
    await page.waitForTimeout(2000);
  await page.waitForTimeout(1500);
  const summary = await view
    .locator(".rz-holen-ergebnis")
    .first()
    .textContent()
    .catch(() => null);
  console.log("SUMMARY:", summary);
  const afterFetch = await countAsked();
  console.log("REQUESTS after fetch:", JSON.stringify(afterFetch));
  const fetchMarketLists = afterFetch.marketList - afterSearch.marketList;
  console.log("market list reads during the fetch:", fetchMarketLists);
  await shot("8-summary-light-1400");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800);
  await shot("9-summary-light-390");
  await dark();
  await shot("10-summary-dark-390");
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.waitForTimeout(800);
  await dark();
  await shot("11-summary-dark-1400");
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "shopPlan" }), ID);
  await page.waitForTimeout(2000);
  await shot("12-plan-dark-1400");
  const notes = await page.evaluate(async () => {
    const res = {};
    for (const f of app.vault.getMarkdownFiles().filter((x) => /^(Prices|Preise)\//.test(x.path))) {
      const t = await app.vault.read(f);
      const fm = t.split("---")[1] ?? "";
      const pick = (k) => new RegExp(`^${k}: (.*)$`, "m").exec(fm)?.[1];
      res[f.path] = {
        offers: pick("offers"),
        regular: pick("regular"),
        attempt: pick("attempt"),
        week: pick("week"),
        region: pick("region"),
        market: pick("market"),
      };
    }
    return res;
  });
  console.log("NOTES:", JSON.stringify(notes, null, 2));
  fs.writeFileSync(
    path.join(out, "result.json"),
    JSON.stringify({ found, summary, notes, requests: { afterSearch, afterFetch, fetchMarketLists }, errors }, null, 2),
  );
  const bad = errors.filter((e) => !/favicon|DevTools/.test(e));
  failed = bad.length;
  for (const e of bad) console.error("console error:", e);
  await browser.close();
} finally {
  obsidian.stop();
}
process.exit(failed ? 1 : 0);
