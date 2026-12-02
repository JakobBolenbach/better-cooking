// `pnpm e2e:fetch`: one real "Fetch prices" run in the throwaway vault against the live sites of the chains (a run the user started: the
// button is tapped by this script, the first-run notice confirmed). A Stores note with an Aldi Nord, Penny, Kaufland and Globus store and a
// short shopping list are written into the vault; screenshots (notice, progress, summary, plan) and the counts per store go to
// dev/e2e/.run/fetch. Local dev tool, not part of CI and not part of `pnpm e2e`. Env: BC_E2E_PORT (default 9334), UI_LANG, HEADLESS=0, SKIP_BUILD=1,
// CHAIN_TIMEOUT_S (default 300). It touches nothing outside dev/e2e/.run.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { ensureObsidian, setupVault, startObsidian } from "./obsidian.mjs";
import { ready, waitForPlugin } from "./shoot.mjs";

const repo = path.resolve(import.meta.dirname, "..", "..");
const runDir = path.join(import.meta.dirname, ".run");
const out = path.join(runDir, "fetch");
const port = Number(process.env.BC_E2E_PORT ?? 9334);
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
// Markets from saved real pages (Penny 530027 in region 15A-08-26, Kaufland DE1430, Globus rie/bochum).
const STORES = `# ${de ? "Läden" : "Stores"}

## Aldi Nord
- ${de ? "Kette" : "Chain"}: aldi-nord

## Penny
- ${de ? "Kette" : "Chain"}: penny
- ${de ? "Markt" : "Market"}: 530027 · Penny Hasporter Damm 110-114, 27749 Delmenhorst
- Region: 15A-08-26

## Kaufland
- ${de ? "Kette" : "Chain"}: kaufland
- ${de ? "Markt" : "Market"}: DE1430 · Kaufland

## Globus
- ${de ? "Kette" : "Chain"}: globus
- ${de ? "Markt" : "Market"}: rie/bochum · Globus Bochum

## Rewe
- ${de ? "Kette" : "Chain"}: rewe
`;
const LIST = `# ${de ? "Einkaufsliste" : "Shopping list"}\n\n- [ ] 1 l Milch\n- [ ] 250 g Butter\n- [ ] 500 g Zwiebeln\n- [ ] 500 g Nudeln\n- [ ] 500 g Tomaten\n`;
const storesFile = path.join(vault, de ? "Läden.md" : "Stores.md");
fs.writeFileSync(storesFile, STORES);
fs.writeFileSync(path.join(vault, de ? "Einkaufsliste.md" : "Shopping list.md"), LIST);
fs.rmSync(path.join(vault, de ? "Preise" : "Prices"), { recursive: true, force: true });
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const obsidian = await startObsidian({
  appDir,
  userdata,
  port,
  logFile: path.join(runDir, "obsidian-fetch.log"),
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
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "shopPlan" }), ID);
  await page.waitForSelector(VIEW, { state: "visible" });
  await page.waitForTimeout(1500);
  const shot = async (name) => page.screenshot({ path: path.join(out, `${name}.png`) });
  const view = page.locator(VIEW);
  await shot("1-plan-before");
  await view
    .getByRole("button", { name: /^(Fetch prices|Preise holen)$/ })
    .first()
    .click();
  await page.waitForTimeout(500);
  await shot("2-notice");
  await view.getByRole("button", { name: /^(Got it, fetch prices|Verstanden, Preise holen)$/ }).click();
  await page.waitForTimeout(3000);
  await shot("3-progress");
  const limit = Number(process.env.CHAIN_TIMEOUT_S ?? 300) * 1000;
  const t0 = Date.now();
  let progress = 0;
  while (Date.now() - t0 < limit && !(await view.locator(".rz-holen-ergebnis").count())) {
    await page.waitForTimeout(2000);
    if (Date.now() - t0 > (progress + 1) * 20000) await shot(`3-progress-${++progress}`);
  }
  await page.waitForTimeout(1500);
  const summary = await view
    .locator(".rz-holen-ergebnis")
    .first()
    .textContent()
    .catch(() => null);
  console.log("SUMMARY:", summary);
  await shot("4-summary-plan");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800);
  await shot("5-summary-phone");
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.evaluate(() => app.changeTheme("obsidian"));
  await page.waitForTimeout(800);
  await shot("6-summary-dark");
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
        result: pick("result"),
        week: pick("week"),
        preview: pick("preview"),
        baseline: pick("baseline"),
        region: pick("region"),
        misses: (fm.match(/^misses:\n((?:\s+- .*\n)*)/m)?.[1] ?? "").split("\n").filter(Boolean).length,
        bytes: t.length,
      };
    }
    return res;
  });
  console.log("NOTES:", JSON.stringify(notes, null, 2));
  fs.writeFileSync(path.join(out, "result.json"), JSON.stringify({ summary, notes, errors }, null, 2));
  const bad = errors.filter((e) => !/favicon|DevTools/.test(e));
  failed = bad.length;
  for (const e of bad) console.error("console error:", e);
  await browser.close();
} finally {
  obsidian.stop();
}
process.exit(failed ? 1 : 0);
