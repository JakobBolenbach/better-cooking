// `pnpm e2e:chain`: the switch to prices per chain in real Obsidian (ADR 0012 D15), then one real "Fetch prices" run against the live sites. A throwaway
// vault gets a Stores note and prices notes in the shape of 1.2.0-beta.5 (two Penny stores, one Aldi Nord store, a hand price and a product choice per
// store, a note per store with offers, regular prices and a miss), the script taps the banner, the dialog and "Switch now" like a user, then
// "Fetch prices"; screenshots (banner, the fetch before the switch, dialog, after the switch, plan) and the counts go to dev/e2e/.run/chain. Local dev tool,
// not part of CI and not part of `pnpm e2e`. Env: BC_E2E_PORT (default 9335), UI_LANG, HEADLESS=0, SKIP_BUILD=1, CHAIN_TIMEOUT_S (default 300).
// It touches nothing outside dev/e2e/.run.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { pennyMarketPair } from "./liveMarket.mjs";
import { datedNote, ensureObsidian, setupVault, startObsidian } from "./obsidian.mjs";
import { ready, waitForPlugin } from "./shoot.mjs";

const repo = path.resolve(import.meta.dirname, "..", "..");
const runDir = path.join(import.meta.dirname, ".run");
const out = path.join(runDir, "chain");
const port = Number(process.env.BC_E2E_PORT ?? 9335);
const lang = process.env.UI_LANG ?? "en";
const de = lang === "de";
const ID = "better-cooking";
const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';

if (process.env.SKIP_BUILD !== "1") {
  const build = spawnSync("pnpm", ["build"], { cwd: repo, stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);
}
const appDir = await ensureObsidian();
const { vault, userdata } = setupVault(repo, runDir, lang);
const [a, b] = await pennyMarketPair();
const L = de
  ? {
      chain: "Kette",
      market: "Markt",
      prices: "Preise",
      tip: "Tipp",
      folder: "Preise",
      stores: "Läden",
      list: "Einkaufsliste",
    }
  : {
      chain: "Chain",
      market: "Market",
      prices: "Prices",
      tip: "Tip",
      folder: "Prices",
      stores: "Stores",
      list: "Shopping list",
    };
const section = (name, chain, market) =>
  `## ${name}\n- ${L.chain}: ${chain}\n${market ? `- ${L.market}: ${market.id} · ${market.label}\n- Region: ${market.region}\n` : ""}- ${L.prices}: [[${L.folder}/${name}]]\n`;
const STORES = `# ${L.stores}

${section("Penny Köln A", "penny", a)}
${section("Penny Köln B", "penny", b)}
${section("Aldi Nord", "aldi-nord")}
## Corner shop
- ${de ? "Ort" : "Place"}: Köln

## ${de ? "Preise" : "Prices"}

| ${de ? "Laden | Artikel | Marke | Preis | Menge | Ab | Bis | Gesehen | Quelle" : "Store | Item | Brand | Price | Amount | From | Until | Seen | Source"} |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Penny Köln A | ${de ? "Milch" : "Milk"} |  | 1.09 | 1 l |  |  | 2026-11-20 | manual |
| Penny Köln B | ${de ? "Milch" : "Milk"} |  | 0.99 | 1 l |  |  | 2026-11-21 | manual |
| Aldi Nord | ${de ? "Butter" : "Butter"} |  | 1.79 | 250 g |  |  | 2026-11-20 | manual |
| Corner shop | ${de ? "Zwiebeln" : "Onions"} |  | 1.20 | 1 kg |  |  | 2026-11-20 | manual |

## ${de ? "Produktwahl" : "Product choices"}

| ${de ? "Artikel | Laden | Produkt | Wahl" : "Item | Store | Product | Choice"} |
| --- | --- | --- | --- |
| ${de ? "Milch" : "Milk"} | Penny Köln A | Vollmilch | ${de ? "ja" : "yes"} |
| ${de ? "Milch" : "Milk"} | Penny Köln B | Vollmilch | ${de ? "nein" : "no"} |
`;
const LIST = `# ${L.list}\n\n- [ ] 1 l ${de ? "Milch" : "Milk"}\n- [ ] 250 g Butter\n- [ ] 500 g ${de ? "Zwiebeln" : "Onions"}\n- [ ] 500 g ${de ? "Nudeln" : "Pasta"}\n- [ ] 500 g ${de ? "Tomaten" : "Tomatoes"}\n`;
// A note per store in the shape of the beta: the Aldi fixture with the chain, market and region of the store; no `format` line. The Penny notes are
// a week old (their offers are stale), so the fetch after the switch really reads Penny's pages; the Aldi Nord note is of today.
const template = fs
  .readFileSync(path.join(repo, "tests", "fixtures", "lists", `${L.folder}-Aldi.md`), "utf8")
  .replace(/^format: chain\n/m, "");
const DAY = 86_400_000;
const oldNote = (chain, market, name, extra = "", ago = 0) => {
  let t = template.replace("chain: aldi-nord", `chain: ${chain}`).replace("parser: aldi-nord@1", `parser: ${chain}@1`);
  if (market)
    t = t.replace(
      `chain: ${chain}\n`,
      `chain: ${chain}\nmarket: ${JSON.stringify(market.id)}\nregion: ${JSON.stringify(market.region)}\n`,
    );
  t = t.replace("misses:", "misses:").replace("offers: 3", `${extra}offers: 3`);
  return datedNote(t.replace("# Aldi:", `# ${name}:`), new Date(Date.now() - ago * DAY));
};
fs.writeFileSync(path.join(vault, `${L.stores}.md`), STORES);
fs.writeFileSync(path.join(vault, `${L.list}.md`), LIST);
fs.rmSync(path.join(vault, L.folder), { recursive: true, force: true });
fs.mkdirSync(path.join(vault, L.folder), { recursive: true });
fs.writeFileSync(
  path.join(vault, L.folder, "Penny Köln A.md"),
  oldNote("penny", a, "Penny Köln A", 'misses:\n  - "nudeln 2026-11-30"\n', 7),
);
fs.writeFileSync(path.join(vault, L.folder, "Penny Köln B.md"), oldNote("penny", b, "Penny Köln B", "", 8));
fs.writeFileSync(path.join(vault, L.folder, "Aldi Nord.md"), oldNote("aldi-nord", null, "Aldi Nord"));
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const obsidian = await startObsidian({
  appDir,
  userdata,
  port,
  logFile: path.join(runDir, "obsidian-chain.log"),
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
  const files = () =>
    page.evaluate(async () => {
      const res = {};
      for (const f of app.vault.getMarkdownFiles().filter((x) => /^(Prices|Preise)\//.test(x.path))) {
        const t = await app.vault.read(f);
        const fm = t.split("---")[1] ?? "";
        const pick = (k) => new RegExp(`^${k}: (.*)$`, "m").exec(fm)?.[1];
        res[f.path] = {
          format: pick("format"),
          market: pick("market"),
          region: pick("region"),
          offers: pick("offers"),
          regular: pick("regular"),
          attempt: pick("attempt"),
          result: pick("result"),
          misses: (fm.match(/^misses:\n((?:\s+- .*\n)*)/m)?.[1] ?? "").split("\n").filter(Boolean).length,
          regions: (fm.match(/^regions:\n((?:\s+- .*\n)*)/m)?.[1] ?? "").split("\n").filter(Boolean).length,
          left: (fm.match(/^migrated-left:\n((?:\s+- .*\n)*)/m)?.[1] ?? "").split("\n").filter(Boolean).length,
        };
      }
      return res;
    });
  const named = (re) => view.getByRole("button", { name: re });
  const MIGRATE = /^(Switch to prices per chain|Auf Preise je Kette umstellen)$/;
  await shot("1-banner");
  console.log("BEFORE:", JSON.stringify(await files()));
  // A fetch before the switch: the chains with an old note say so and write nothing.
  await named(/^(Fetch prices|Preise holen)$/)
    .first()
    .click();
  await page.waitForTimeout(500);
  await named(/^(Got it, fetch prices|Verstanden, Preise holen)$/).click();
  await page.waitForTimeout(4000);
  const before = await view
    .locator(".rz-holen-ergebnis")
    .first()
    .textContent()
    .catch(() => null);
  console.log("FETCH BEFORE THE SWITCH:", before);
  await shot("2-fetch-before-switch");
  const stillOld = await files();
  await named(MIGRATE).first().click();
  await page.waitForTimeout(500);
  await shot("3-dialog");
  const dialog = await view.locator(".rz-umstellen").first().innerText();
  console.log("DIALOG:\n" + dialog);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await shot("3-dialog-phone");
  await page.setViewportSize({ width: 1400, height: 900 });
  await named(/^(Switch now|Jetzt umstellen)$/).click();
  await page.waitForTimeout(3000);
  await shot("4-switched");
  const switched = await files();
  console.log("SWITCHED:", JSON.stringify(switched));
  const stores = await page.evaluate(async () => {
    const f = app.vault.getMarkdownFiles().find((x) => /^(Stores|Läden)\.md$/.test(x.path));
    return f ? await app.vault.read(f) : "";
  });
  console.log("STORES NOTE AFTER:\n" + stores);
  // The migrated national "Aldi Nord" row stays `auto` without coordinates (ADR D15): no destination. With no place the bar asks for one; with a place
  // (a town centre in Köln, written like the place block does) it says the row has no coordinates. Both are shot, the plan at 390 px as well.
  await page.waitForTimeout(1000);
  const idleHint = async (name) => {
    const t = await view
      .locator(".rz-holen-hinweis")
      .allInnerTexts()
      .catch(() => []);
    console.log(`IDLE HINT (${name}):`, JSON.stringify(t));
    await shot(`5a-idle-${name}`);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(600);
    await shot(`5a-idle-${name}-phone`);
    await page.setViewportSize({ width: 1400, height: 900 });
    return t;
  };
  const idleNoPlace = await idleHint("no-place");
  const keys = de ? ["ort", "ort-koordinaten", "umkreis"] : ["place", "place-coordinates", "radius"];
  await page.evaluate(async (k) => {
    const f = app.vault.getMarkdownFiles().find((x) => /^(Stores|Läden)\.md$/.test(x.path));
    await app.vault.process(f, (t) => `---\n${k[0]}: Köln\n${k[1]}: "50.94, 6.96"\n${k[2]}: 15\n---\n${t}`);
  }, keys);
  await page.waitForTimeout(1500);
  const idleWithPlace = await idleHint("place");
  const limit = Number(process.env.CHAIN_TIMEOUT_S ?? 300) * 1000;
  await named(/^(Fetch prices|Preise holen)$/)
    .first()
    .click();
  const t0 = Date.now();
  await page.waitForTimeout(3000);
  await shot("5-progress");
  while (Date.now() - t0 < limit && !(await view.locator(".rz-holen-ergebnis").count()))
    await page.waitForTimeout(2000);
  await page.waitForTimeout(1500);
  const summary = await view
    .locator(".rz-holen-ergebnis")
    .first()
    .textContent()
    .catch(() => null);
  console.log("SUMMARY:", summary);
  await shot("6-summary-plan");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800);
  await shot("7-plan-phone");
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.evaluate(() => app.changeTheme("obsidian"));
  await page.waitForTimeout(800);
  await shot("8-plan-dark");
  const after = await files();
  console.log("AFTER FETCH:", JSON.stringify(after, null, 2));
  fs.writeFileSync(
    path.join(out, "result.json"),
    JSON.stringify(
      { before, dialog, stillOld, switched, after, summary, idleNoPlace, idleWithPlace, stores, errors },
      null,
      2,
    ),
  );
  const bad = errors.filter((e) => !/favicon|DevTools/.test(e));
  failed = bad.length;
  for (const e of bad) console.error("console error:", e);
  await browser.close();
} finally {
  obsidian.stop();
}
process.exit(failed ? 1 : 0);
