// `pnpm e2e:off`: the shopping list in real Obsidian with the experimental price comparison OFF, as in a new install (ADR 0020). Checks that the list has no button
// "Plan" and no button "Stores & prices", that a request for the page "Stores & prices" or "Shopping plan" shows the shopping list, that the settings of the shopping
// list offer the purchase history and hide the plan's settings, and that no price, store, place or map host was asked (what the window's network log and a wrapper of
// `requestUrl` can see; requests of Obsidian's main process are not visible to this harness). Screenshots go to dev/e2e/.run/off. Local dev tool, not part of CI and
// not part of `pnpm e2e`. Env: BC_E2E_PORT (default 9461), UI_LANG (default en), HEADLESS=0, SKIP_BUILD=1.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { ensureObsidian, setupVault, startObsidian } from "./obsidian.mjs";
import { ready, waitForPlugin } from "./shoot.mjs";

const repo = path.resolve(import.meta.dirname, "..", "..");
const runDir = path.join(import.meta.dirname, ".run");
const out = path.join(runDir, "off");
const port = Number(process.env.BC_E2E_PORT ?? 9461);
const lang = process.env.UI_LANG ?? "en";
const ID = "better-cooking";
const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';
const WATCHED = /(aldi|penny|kaufland|globus|fristo|lidl|edeka|rewe|komoot|overpass|openstreetmap)/i;

if (process.env.SKIP_BUILD !== "1") {
  const build = spawnSync("pnpm", ["build"], { cwd: repo, stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);
}
const appDir = await ensureObsidian();
const { userdata } = setupVault(repo, runDir, lang, { priceComparison: false });
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const obsidian = await startObsidian({
  appDir,
  userdata,
  port,
  logFile: path.join(runDir, "obsidian-off.log"),
  headless: process.env.HEADLESS !== "0",
});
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
  const asked = [];
  page.on("request", (r) => WATCHED.test(new URL(r.url()).hostname) && asked.push(r.url()));
  await ready(page, lang);
  await waitForPlugin(page, "price comparison off");
  await page.evaluate(() => {
    const w = window;
    const real = w.requestUrl;
    w.__asked = [];
    if (typeof real === "function") w.requestUrl = (o) => (w.__asked.push(typeof o === "string" ? o : o.url), real(o));
  });
  await page.evaluate(() => {
    app.workspace.leftSplit?.collapse?.();
    app.workspace.rightSplit?.collapse?.();
  });
  const open = async (start) => {
    await page.evaluate(([id, s]) => app.plugins.plugins[id].open(s), [ID, start]);
    await page.waitForSelector(VIEW, { state: "visible" });
    await page.waitForTimeout(800);
  };
  const buttons = () => page.$$eval(`${VIEW} button`, (bs) => bs.map((b) => b.textContent.trim()));
  const title = () => page.$eval(`${VIEW} h1`, (h) => h.textContent.trim()).catch(() => "");
  await page.evaluate(() => document.querySelectorAll(".notice").forEach((n) => n.remove()));

  await open({ page: "shopping" });
  const shopTitle = await title();
  const labels = await buttons();
  const names = lang === "de" ? ["Plan", "Läden & Preise"] : ["Plan", "Stores & prices"];
  check(!labels.some((l) => names.some((n) => l.includes(n))), `the shopping list has no ${names.join(" / ")} button`);
  await page.screenshot({ path: path.join(out, "shopping-without-plan-buttons.png") });
  for (const p of ["stores", "shopPlan"]) {
    await open({ page: p });
    check((await title()) === shopTitle, `page "${p}" shows the shopping list (${await title()})`);
  }
  await page.screenshot({ path: path.join(out, "price-page-falls-back.png") });
  await open({ page: "settings" });
  await page.waitForTimeout(300);
  await page.click(`${VIEW} [data-row="shopping"]`);
  await page.waitForTimeout(500);
  const rows = await buttons();
  check(
    rows.some((l) => /Purchase history|Einkaufsverlauf/.test(l)),
    "the settings offer the purchase history",
  );
  check(!(await page.$(`${VIEW} #rz-set-shopMaxStores`)), "the plan's settings are not shown");
  check(!!(await page.$(`${VIEW} #rz-set-shopExperimental`)), "the setting itself is shown");
  await page.screenshot({ path: path.join(out, "settings-shopping-off.png") });
  const viaWrapper = await page.evaluate(() => window.__asked ?? []);
  const hosts = [...asked, ...viaWrapper.filter((u) => WATCHED.test(String(u)))];
  check(hosts.length === 0, `no price, store, place or map host was asked (${hosts.length})`);
} catch (e) {
  console.error(e);
  failed++;
} finally {
  obsidian.stop();
}
process.exit(failed ? 1 : 0);
