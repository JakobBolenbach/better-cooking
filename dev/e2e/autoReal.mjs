// `pnpm e2e:auto`: one real automatic fetch (opening the plan by the Plan button) in the throwaway vault against the live sites of the chains (the plan is opened by this script's
// tap on the Plan button, the first-run box set as the notice leaves it). A Stores note with an Aldi Nord, Penny, Kaufland and Globus store and a
// short shopping list are written into the vault; screenshots (notice, progress, summary, plan) and the counts per store go to
// dev/e2e/.run/auto. Local dev tool, not part of CI and not part of `pnpm e2e`. Env: BC_E2E_PORT (default 9334), UI_LANG, HEADLESS=0, SKIP_BUILD=1,
// CHAIN_TIMEOUT_S (default 300). It touches nothing outside dev/e2e/.run.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { ensureObsidian, setupVault, startObsidian } from "./obsidian.mjs";
import { ready, waitForPlugin } from "./shoot.mjs";

const repo = path.resolve(import.meta.dirname, "..", "..");
const runDir = path.join(import.meta.dirname, ".run");
const out = path.join(runDir, "auto");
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
  logFile: path.join(runDir, "obsidian-auto.log"),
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
  const shot = async (name) => page.screenshot({ path: path.join(out, `${name}.png`) });
  const view = page.locator(VIEW);
  const openPage = async (p) => {
    await page.evaluate(([id, pg]) => app.plugins.plugins[id].open({ page: pg }), [ID, p]);
    await page.waitForSelector(VIEW, { state: "visible" });
    await page.waitForTimeout(1200);
  };
  const planButton = () => view.getByRole("button", { name: /^(Plan)$/ });
  // A. A device that has not confirmed anything: the Plan button fetches nothing, the notice has the ticked box.
  await openPage("shopping");
  await planButton().click();
  await page.waitForTimeout(2500);
  console.log("A: running after Plan on an unconfirmed device:", (await view.locator(".rz-holen-liste").count()) > 0);
  await view
    .getByRole("button", { name: /^(Fetch prices|Preise holen)$/ })
    .first()
    .click();
  await page.waitForTimeout(500);
  await shot("1-notice-with-box");
  console.log("A: box ticked:", await view.locator(".rz-holen-auto input").isChecked());
  await view.getByRole("button", { name: /^(Not now|Nicht jetzt)$/ }).click();
  // B. The device confirmed and the box is on (as after the notice): opening the plan by the Plan button fetches by itself.
  await page.evaluate(() => {
    app.saveLocalStorage("better-cooking-fetch-confirmed", true);
    app.saveLocalStorage("better-cooking-fetch-auto", true);
  });
  await openPage("shopping");
  await planButton().click();
  for (const [i, ms] of [1000, 3000, 6000].entries()) {
    await page.waitForTimeout(ms);
    console.log(`B: after ${i}: progress shown`, (await view.locator(".rz-holen-liste").count()) > 0);
    await shot(`2-auto-progress-${i}`);
  }
  const limit = Number(process.env.CHAIN_TIMEOUT_S ?? 300) * 1000;
  const t0 = Date.now();
  while (Date.now() - t0 < limit && !(await view.locator(".rz-holen-ergebnis").count()))
    await page.waitForTimeout(2000);
  await page.waitForTimeout(1500);
  const summary = await view
    .locator(".rz-holen-ergebnis")
    .first()
    .textContent()
    .catch(() => null);
  console.log("AUTO SUMMARY:", summary);
  await shot("3-auto-summary-plan");
  // C. Back to the list and Plan again the same day: nothing is asked again (one try per store and day).
  await view
    .getByRole("button", { name: /^(Back|Zurück)$/ })
    .first()
    .click()
    .catch(() => undefined);
  await openPage("shopping");
  await planButton().click();
  await page.waitForTimeout(3000);
  console.log("C: running after the second Plan tap:", (await view.locator(".rz-holen-liste").count()) > 0);
  await shot("4-second-open");
  console.log(
    "tries on the device:",
    await page.evaluate(() => JSON.stringify(app.loadLocalStorage("better-cooking-fetch-auto-tries"))),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800);
  await shot("5-phone");
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.evaluate(() => app.changeTheme("obsidian"));
  await page.waitForTimeout(800);
  await shot("6-dark");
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
