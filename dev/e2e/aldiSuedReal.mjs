// `pnpm e2e:aldi`: Aldi Süd against the live flyer site in a throwaway vault. "Find stores" for 80331 München with only the two Aldi chains ticked
// (Aldi Süd must be offered, Aldi Nord hidden with its reason), for 34117 Kassel the other way round, and for 36037 Fulda (a border) both; then Aldi Süd is added and one real
// "Fetch prices" run reads the flyer. Counts (requests, offers, earlier prices, preview rows) and screenshots go to dev/e2e/.run/aldi. Local dev
// tool, not part of CI and not part of `pnpm e2e`. Env: BC_E2E_PORT (default 9336), UI_LANG, HEADLESS=0, SKIP_BUILD=1, CHAIN_TIMEOUT_S (default 240).
// It touches nothing outside dev/e2e/.run.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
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
fs.writeFileSync(path.join(vault, de ? "Läden.md" : "Stores.md"), `# ${de ? "Läden" : "Stores"}\n`);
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
  }, ID);
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "stores" }), ID);
  await page.waitForSelector(VIEW, { state: "visible" });
  await page.waitForTimeout(1500);
  const shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`) });
  const view = page.locator(VIEW);
  const tickOnlyAldi = async () => {
    for (const n of ["Penny", "Kaufland", "Globus"])
      await view
        .locator("fieldset label", { hasText: new RegExp(`^\\s*${n}\\s*$`) })
        .locator("input")
        .uncheck();
  };
  const search = async (query) => {
    await view.locator("#rz-fi-ort").fill(query);
    await view.locator("form.rz-fi-suche button[type=submit]").click();
    await page.waitForTimeout(800);
    return view.locator(".rz-fi-kette").evaluateAll((els) =>
      els.map((e) => ({
        chain: e.getAttribute("aria-label"),
        rows: e.querySelectorAll(".rz-fi-zeile").length,
        text: [...e.querySelectorAll("p")].map((p) => p.textContent).join(" "),
      })),
    );
  };
  await view.locator('[data-add="find"]').click();
  await tickOnlyAldi();
  const munich = await search("80331 München");
  console.log("MUNICH:", JSON.stringify(munich));
  await shot("1-munich");
  // The result list at phone width and in the dark theme (the hidden chain's reason is the last block).
  const results = view.locator(".rz-fi-ergebnis");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800);
  await results.scrollIntoViewIfNeeded();
  await shot("1b-munich-390");
  await page.evaluate(() => app.changeTheme("obsidian"));
  await page.waitForFunction(() => document.body.classList.contains("theme-dark"));
  await page.evaluate(() => app.workspace.trigger("css-change"));
  await page.waitForTimeout(1500);
  await results.scrollIntoViewIfNeeded();
  await shot("1c-munich-dark-390");
  const overflow = await page.evaluate(() => document.scrollingElement.scrollWidth > window.innerWidth + 1);
  check(!overflow, "390 px: the page does not scroll sideways");
  await page.evaluate(() => app.changeTheme("moonstone"));
  await page.evaluate(() => app.workspace.trigger("css-change"));
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.waitForTimeout(800);
  check(
    munich.some((c) => c.chain === "Aldi Süd" && c.rows === 1),
    "80331: Aldi Süd is offered",
  );
  check(
    munich.some((c) => c.chain === "Aldi Nord" && c.rows === 1 && !/Kein Markt nötig/.test(c.text)),
    "80331: Aldi Nord is not offered as a result, only as the way out (its own Add row under the reason)",
  );
  check(
    munich.some((c) => c.chain === "Aldi Nord" && /Aldi Süd/.test(c.text)),
    "80331: Aldi Nord is hidden with a reason",
  );
  const kassel = await search("34117 Kassel");
  console.log("KASSEL:", JSON.stringify(kassel));
  check(
    kassel.some((c) => c.chain === "Aldi Nord" && c.rows === 1),
    "34117: Aldi Nord is offered",
  );
  check(
    kassel.some((c) => c.chain === "Aldi Süd" && c.rows === 1 && !/Kein Markt nötig/.test(c.text)),
    "34117: Aldi Süd is not offered as a result, only as the way out (its own Add row under the reason)",
  );
  const fulda = await search("36037 Fulda");
  check(fulda.filter((c) => c.rows === 1).length === 2, "36037 Fulda (a border): both Aldi chains are offered");
  const town = await search("München");
  check(town.filter((c) => c.rows === 1).length === 2, "town only: both Aldi chains are offered");
  await search("80331 München");
  await view.locator('.rz-fi-kette[aria-label="Aldi Süd"] button').first().click();
  await page.waitForTimeout(700);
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
    bytes: note?.text.length,
  };
  console.log("NOTE STATS:", JSON.stringify(stats));
  console.log("NOTE HEAD:\n" + rows.slice(0, 30).join("\n"));
  check(!!note, "the prices note of Aldi Süd was written");
  check(
    asked.every((u) => new URL(u).hostname === "prospekt.aldi-sued.de"),
    "only prospekt.aldi-sued.de was asked",
  );
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "shopPlan" }), ID);
  await page.waitForTimeout(2500);
  await shot("4-plan");
  fs.writeFileSync(
    path.join(out, "result.json"),
    JSON.stringify({ munich, kassel, summary, stats, requests: asked.length, errors }, null, 2),
  );
  const bad = errors.filter((e) => !/favicon|DevTools/.test(e));
  failed += bad.length;
  for (const e of bad) console.error("console error:", e);
  await browser.close();
} finally {
  obsidian.stop();
}
process.exit(failed ? 1 : 0);
