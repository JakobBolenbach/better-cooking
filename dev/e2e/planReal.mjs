// `pnpm e2e:plan`: the shopping plan with route and reference prices in real Obsidian against the live sites (ADR 0012 D7 to D9, #337). A throwaway vault gets
// a shopping list of 17 lines like a few recipes would write them; the script geocodes a place (default "50667 Köln") and runs the radius search through the
// plugin's own service (live requests: Photon, the chains' store lists, Overpass), writes the place and the stops into the Stores note, opens the shopping plan,
// taps "Fetch prices" and the notice like a user, waits for the run, and then reads the plan from the page: the stops in route order, the link of the button
// "Route in Google Maps", the reference prices, the items that have a price (of 17) and the ones that have none. It shoots the page (1400 and 390 px, light
// and dark) and the map (after the tap on "Show map": tiles come from OpenStreetMap through `requestUrl`). Output: dev/e2e/.run/plan (screenshots, result.json).
// Local dev tool, not part of CI and not part of `pnpm e2e`. Env: BC_E2E_PORT (default 9336), UI_LANG (default de), PLACE, RADIUS (default 15), HEADLESS=0,
// SKIP_BUILD=1, PLAN_TIMEOUT_S (default 600). It touches nothing outside dev/e2e/.run. Sends the requests of a radius search and a price run, once.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { ensureObsidian, setupVault, startObsidian } from "./obsidian.mjs";
import { ready, waitForPlugin } from "./shoot.mjs";
import { isCspViolation, loadInSnapshotCsp, visibleTiles } from "./tileCheck.mjs";

const repo = path.resolve(import.meta.dirname, "..", "..");
const runDir = path.join(import.meta.dirname, ".run");
const out = path.join(runDir, "plan");
const port = Number(process.env.BC_E2E_PORT ?? 9336);
const lang = process.env.UI_LANG ?? "de";
const de = lang === "de";
const place = process.env.PLACE ?? "50667 Köln";
const radius = Number(process.env.RADIUS ?? 15);
const ID = "better-cooking";
const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';

if (process.env.SKIP_BUILD !== "1") {
  const build = spawnSync("pnpm", ["build"], { cwd: repo, stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);
}
const appDir = await ensureObsidian();
const { vault, userdata } = setupVault(repo, runDir, lang);

// 17 lines as real recipes write them (stock from the jar, ground pepper, herbs by the sprig, "Nudeln (z. B. ...)", water, an amount after the name).
const LINES = de
  ? [
      "Geflügelfond aus dem Glas",
      "frisch gemahlener Pfeffer",
      "geriebene Muskatnuss",
      "Walnusskerne ersatzweise Haselnusskerne",
      "2 Zweige Thymian",
      "Rosmarin",
      "Schalotte",
      "Rosenkohl",
      "Nudeln (z. B. Pappardelle)",
      "Wasser",
      "2 EL Butter",
      "Salz",
      "Milch",
      "Reis",
      "Zitrone",
      "Ingwer",
      "Puderzucker 500 g",
    ]
  : [
      "400 g spaghetti",
      "2 onions",
      "3 cloves garlic",
      "500 g minced beef",
      "800 g tinned tomatoes",
      "2 tbsp olive oil",
      "1 tsp salt",
      "250 ml cream",
      "100 g parmesan",
      "1 bunch parsley",
      "500 ml milk",
      "250 g butter",
      "500 g flour",
      "200 g sugar",
      "6 eggs",
      "300 g carrots",
      "1 l vegetable stock",
    ];
const listName = de ? "Einkaufsliste" : "Shopping list";
fs.writeFileSync(path.join(vault, `${listName}.md`), `# ${listName}\n\n${LINES.map((l) => `- [ ] ${l}`).join("\n")}\n`);
fs.rmSync(path.join(vault, de ? "Läden.md" : "Stores.md"), { force: true });
// No fixture price notes: the run starts from a vault that has never fetched a price, so every price below is from the live sites.
fs.rmSync(path.join(vault, de ? "Preise" : "Prices"), { recursive: true, force: true });
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const obsidian = await startObsidian({
  appDir,
  userdata,
  port,
  logFile: path.join(runDir, "obsidian-plan.log"),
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
  page.on("console", (m) => (m.type() === "error" || isCspViolation(m.text())) && errors.push(m.text()));
  await ready(page, lang);
  await waitForPlugin(page, "start");
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.evaluate(() => app.changeTheme("moonstone"));
  await page.evaluate(() => {
    app.workspace.leftSplit?.collapse?.();
    app.workspace.rightSplit?.collapse?.();
  });
  const shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`) });

  // The place and the stops, through the plugin's own services (the same calls the buttons of the Stores page make).
  const search = await page.evaluate(
    async ({ id, typed, km }) => {
      const p = app.plugins.plugins[id];
      const g = await p.radius.geocode(typed);
      const home = g.candidates[0];
      if (!home) return { geocode: g.status };
      await p.stores.setPlace({ text: typed, coords: { lat: home.lat, lng: home.lng }, radius: km });
      const r = await p.radius.search({
        home: { lat: home.lat, lng: home.lng },
        radius: km,
        chains: ["aldi-nord", "aldi-sued", "penny", "kaufland", "globus", "fristo", "lidl"],
      });
      return {
        geocode: g.status,
        status: r.status,
        requests: r.requests,
        bytes: r.bytes,
        reports: r.reports.map((x) => ({
          name: x.name,
          status: x.status,
          inRadius: x.inRadius,
          kept: x.kept,
          reason: x.reason,
        })),
      };
    },
    { id: ID, typed: place, km: radius },
  );
  console.log("SEARCH:", JSON.stringify(search));
  const stores = () =>
    page.evaluate(async () => {
      const f = app.vault.getMarkdownFiles().find((x) => /^(Stores|Läden)\.md$/.test(x.path));
      return f ? await app.vault.read(f) : "";
    });
  const note = await stores();
  fs.writeFileSync(path.join(out, "stores-note.md"), note);
  console.log(`STORES NOTE: ${note.split("\n").filter((l) => /^\| /.test(l)).length} table rows`);

  // The setting for reference prices starts off (ADR 0012 D9): this run turns it on, and the notice's own box is ticked below like a user would.
  await page.evaluate((id) => app.plugins.plugins[id].save({ shopReference: true }), ID);
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "shopPlan" }), ID);
  await page.waitForSelector(VIEW, { state: "visible" });
  await page.waitForTimeout(2000);
  const view = page.locator(VIEW);
  const named = (re) => view.getByRole("button", { name: re });
  await shot("1-before-fetch");
  await named(/^(Fetch prices|Preise holen)$/)
    .first()
    .click();
  await page.waitForTimeout(600);
  await shot("2-notice");
  const notice = await view
    .locator(".rz-holen-frage")
    .first()
    .innerText()
    .catch(() => "");
  const refBox = view.locator("[data-reference-box] input").first();
  const refUnticked = (await refBox.count()) ? !(await refBox.isChecked()) : null;
  if (await refBox.count()) await refBox.check();
  await shot("2b-notice-ticked");
  await named(/^(Got it, fetch prices|Verstanden, Preise holen)$/).click();
  const limit = Number(process.env.PLAN_TIMEOUT_S ?? 600) * 1000;
  const t0 = Date.now();
  await page.waitForTimeout(3000);
  await shot("3-progress");
  while (Date.now() - t0 < limit && !(await view.locator(".rz-holen-ergebnis").count()))
    await page.waitForTimeout(2000);
  await page.waitForTimeout(2500);
  const summary = await view
    .locator(".rz-holen-ergebnis")
    .first()
    .textContent()
    .catch(() => null);
  console.log("SUMMARY:", summary);

  // What the page shows.
  const read = () =>
    page.evaluate(() => {
      const t = (el) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
      const root = document.querySelector('.workspace-leaf-content[data-type="rezepte-view"]');
      const sections = [...root.querySelectorAll(".rz-sp-laden:not(.rz-sp-richt)")].map((s) => ({
        head: t(s.querySelector(".rz-sp-kopf")),
        stop: t(s.querySelector(".rz-sp-halt")),
        lines: [...s.querySelectorAll(".rz-sp-zeile")].map(
          (li) =>
            `${t(li.querySelector(".rz-sp-name"))} | ${t(li.querySelector(".rz-sp-fakten"))} | ${t(li.querySelector(".rz-sp-preis"))}`,
        ),
        sum: t(s.querySelector(".rz-sp-summe")),
      }));
      const ref = [...root.querySelectorAll("[data-reference] .rz-sp-zeile")].map((li) => ({
        name: t(li.querySelector(".rz-sp-name")),
        facts: t(li.querySelector(".rz-sp-fakten")),
        price: t(li.querySelector(".rz-sp-preis")),
      }));
      const a = root.querySelector("a[data-maps-link]");
      return {
        route: t(root.querySelector(".rz-sp-route")),
        link: a?.getAttribute("href") ?? null,
        sections,
        reference: ref,
        referenceSum: t(root.querySelector("[data-reference] .rz-sp-summe")),
        total: t(root.querySelector(".rz-sp-gesamt")),
        missing: [...root.querySelectorAll(".rz-sp-fehlt .rz-sp-zeile")].map(t),
        notes: [...root.querySelectorAll(".rz-sp-hinweise .rz-hinweis")].map(t),
        overflow: document.scrollingElement.scrollWidth - document.scrollingElement.clientWidth,
      };
    });
  const plan = await read();
  const priced = plan.sections.reduce((n, s) => n + s.lines.length, 0);
  const estimated = plan.reference.length;
  console.log(
    `PRICED: ${priced} by the plan's chains + ${estimated} reference of ${LINES.length} lines; without any price: ${plan.missing.length}`,
  );
  console.log("PLAN:", JSON.stringify(plan, null, 2));
  await view
    .locator(".rz-sp-route")
    .first()
    .scrollIntoViewIfNeeded()
    .catch(() => undefined);
  await shot("4-plan-route");
  await page.evaluate(() =>
    document.querySelector('.workspace-leaf-content[data-type="rezepte-view"] [data-reference]')?.scrollIntoView(),
  );
  await shot("5-plan-reference");

  // The map: tiles are asked only after this tap (again after each reload below: a map is closed when the page is drawn again).
  const showMap = async () => {
    const map = view.locator("[data-map-show]").first();
    if (!(await map.count())) return false;
    await map.click();
    await view
      .locator(".rz-map svg")
      .first()
      .waitFor({ timeout: 15000 })
      .catch(() => undefined);
    await page.waitForTimeout(6000);
    return true;
  };
  if (await showMap()) {
    await view
      .locator(".rz-sp-karte")
      .first()
      .scrollIntoViewIfNeeded()
      .catch(() => undefined);
    await shot("6-map");
    const tiles = await view.locator(".rz-map-kacheln img").count();
    const blocked = await view.locator(".rz-map-hinweis").allInnerTexts();
    const real = await visibleTiles(page, VIEW);
    console.log(`MAP: ${tiles} tiles shown, real and visible: ${real.real}, notes: ${JSON.stringify(blocked)}`);
    plan.mapTiles = tiles;
    plan.mapRealTiles = real.real;
    const snap = await loadInSnapshotCsp(page, VIEW);
    plan.mapSnapshot = snap;
    if (!(snap.total > 0 && snap.loaded === snap.total)) {
      console.error(
        `FAIL: not every tile picture loads under the CSP of the start-up snapshot ${JSON.stringify(snap)}`,
      );
      failed++;
    }
    if (!(real.sources.length > 0 && real.sources.every((u) => u === "data:image/png;base64,"))) {
      console.error(
        `FAIL: a visible tile source is not a data:image/png;base64 address ${JSON.stringify(real.sources)}`,
      );
      failed++;
    }
    if (real.real === 0) {
      console.error("FAIL: the map shows no real tile picture");
      failed++;
    }
    plan.mapNotes = blocked;
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(900);
  await view
    .locator(".rz-sp-route")
    .first()
    .scrollIntoViewIfNeeded()
    .catch(() => undefined);
  await shot("7-phone-route");
  plan.mapRealTilesPhone = (await visibleTiles(page, VIEW)).real;
  if (!plan.mapRealTilesPhone) {
    console.error("FAIL: the phone map shows no real tile picture");
    failed++;
  }
  plan.overflowPhone = (await read()).overflow;
  // The phone branch of the link (no origin) in real Obsidian: emulated mobile, the page drawn again.
  // Obsidian reloads the window when the emulation changes: wait until the app and the plugin are back.
  const reloaded = async (label) => {
    await page.waitForTimeout(1500);
    await ready(page, lang);
    await waitForPlugin(page, label);
  };
  await page.evaluate(() => app.emulateMobile(true)).catch(() => undefined);
  await reloaded("mobile");
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "shopPlan" }), ID);
  await page.waitForTimeout(2500);
  plan.mobileLink = await page.evaluate(
    () =>
      document
        .querySelector('.workspace-leaf-content[data-type="rezepte-view"] a[data-maps-link]')
        ?.getAttribute("href") ?? null,
  );
  console.log(`MOBILE LINK: ${plan.mobileLink}`);
  await shot("7b-emulated-mobile-route");
  await page.evaluate(() => app.emulateMobile(false)).catch(() => undefined);
  await reloaded("desktop");
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "shopPlan" }), ID);
  await page.waitForTimeout(2500);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.evaluate(() => app.changeTheme("obsidian"));
  await page.waitForTimeout(900);
  await view
    .locator(".rz-sp-route")
    .first()
    .scrollIntoViewIfNeeded()
    .catch(() => undefined);
  await showMap();
  await view
    .locator(".rz-sp-route")
    .first()
    .scrollIntoViewIfNeeded()
    .catch(() => undefined);
  await shot("8-dark-route");
  plan.mapRealTilesDark = (await visibleTiles(page, VIEW)).real;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(900);
  await view
    .locator(".rz-sp-route")
    .first()
    .scrollIntoViewIfNeeded()
    .catch(() => undefined);
  await shot("9-phone-dark-route");
  plan.mapRealTilesPhoneDark = (await visibleTiles(page, VIEW)).real;
  for (const [k, n] of [
    ["dark", plan.mapRealTilesDark],
    ["phone dark", plan.mapRealTilesPhoneDark],
  ])
    if (!n) {
      console.error(`FAIL: the ${k} map shows no real tile picture`);
      failed++;
    }
  fs.writeFileSync(
    path.join(out, "result.json"),
    JSON.stringify(
      { place, radius, search, summary, notice, refUnticked, priced, estimated, lines: LINES.length, plan, errors },
      null,
      2,
    ),
  );
  // Every console error fails the run, a Content-Security-Policy violation too (Obsidian's startup snapshot has `img-src app: data:`: tiles are data: pictures).
  const bad = errors.filter((e) => !/favicon|DevTools/.test(e));
  failed += bad.length;
  if (!("mapRealTiles" in plan)) {
    console.error("FAIL: the page had no map to check");
    failed++;
  }
  for (const e of bad) console.error("console error:", e);
  await browser.close();
} finally {
  obsidian.stop();
}
process.exit(failed ? 1 : 0);
