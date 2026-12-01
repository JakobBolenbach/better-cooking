// Drives a running Obsidian over CDP: enables the plugin, opens its pages, takes screenshots.
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { isIgnoredError, isPluginError } from "./errors.mjs";

const ID = "better-cooking";
const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';

/** Waits for the workspace, trusts our own throwaway vault and sets Obsidian's UI language (the plugin follows it on "auto"). */
async function ready(page, lang) {
  await page.waitForFunction(() => window.app?.workspace?.layoutReady, null, { timeout: 30000 });
  // First open of a vault with plugins: "Do you trust the author of this vault?". It is our own throwaway vault.
  const trust = page.getByRole("button", { name: "Trust author and enable plugins" });
  if (await trust.isVisible({ timeout: 2000 }).catch(() => false)) await trust.click();
  if ((await page.evaluate(() => localStorage.getItem("language") ?? "en")) !== lang) {
    await page.evaluate(
      (l) => (l === "en" ? localStorage.removeItem("language") : localStorage.setItem("language", l)),
      lang,
    );
    await page.reload();
    await ready(page, lang);
  }
}

/** Restricted mode off and the plugin on, the same as the toggles in Settings > Community plugins. */
async function enablePlugin(page) {
  const status = await page.evaluate(async (id) => {
    const p = app.plugins;
    if (!p.isEnabled()) await p.setEnable(true);
    // The vault lists the plugin as enabled, so Obsidian loads it by itself once plugins are trusted. Loading it a second
    // time fails ("Attempting to register an existing view type") and leaves a dead instance, so wait before enabling.
    for (let i = 0; i < 40 && !p.plugins[id]?._loaded; i++) await new Promise((r) => setTimeout(r, 250));
    if (!p.plugins[id]?._loaded) await p.enablePluginAndSave(id);
    const pl = p.plugins[id];
    return {
      obsidian: navigator.userAgent.match(/obsidian\/([\d.]+)/)?.[1],
      restrictedMode: !p.isEnabled(),
      loaded: !!pl?._loaded,
      version: pl?.manifest.version,
      recipes: app.vault.getMarkdownFiles().filter((f) => f.path.startsWith("Recipes/")).length,
    };
  }, ID);
  console.log("status", JSON.stringify(status));
  if (!status.loaded) throw new Error("plugin did not load");
}

/** Obsidian 1.15 opens its settings in a popout window on desktop, in a modal on mobile. */
async function shootObsidianSettings(page, shot, out, tag) {
  const popout = await page.evaluate(() => !app.isMobile && (app.setting.shouldUsePopout?.() ?? false));
  const win = popout ? page.context().waitForEvent("page", { timeout: 10000 }) : null;
  await page.evaluate((id) => {
    app.setting.open();
    app.setting.openTabById(id);
  }, ID);
  if (!win) {
    await page.waitForTimeout(800);
    await shot(`${tag}-obsidian-settings-tab`);
    return;
  }
  const w = await win;
  await w.waitForLoadState();
  // Headless windows start tiny; give the popout the size Obsidian asks for.
  await w.setViewportSize({ width: 1000, height: 800 });
  await w.waitForSelector(".setting-item", { timeout: 10000 }).catch(() => {});
  await w.waitForTimeout(1000);
  const file = path.join(out, `${tag}-obsidian-settings-tab.png`);
  await w.screenshot({ path: file });
  console.log("shot", file, "(popout window)");
}

/** One round of pages in the current size and theme. Extend the list here to cover a screen you changed. */
async function round(page, out, tag) {
  const openPage = async (start) => {
    await page.evaluate(([id, s]) => app.plugins.plugins[id].open(s), [ID, start]);
    await page.waitForSelector(VIEW, { state: "visible" });
    await page.waitForTimeout(800);
  };
  const shot = async (name) => {
    const file = path.join(out, `${name}.png`);
    await page.screenshot({ path: file });
    console.log("shot", file);
  };
  await page.evaluate(() => {
    app.workspace.leftSplit?.collapse?.();
    app.workspace.rightSplit?.collapse?.();
  });
  const recipe = (await page.evaluate(() => app.vault.getMarkdownFiles().map((f) => f.path))).filter((f) =>
    f.startsWith("Recipes/"),
  );
  const named = (re) => recipe.find((f) => re.test(f)) ?? recipe[0];
  const pages = [
    ["overview", { page: "overview" }], // with the "Imports" section (two jobs written by setupVault)
    ["recipe", { recipe: named(/focaccia/i) }],
    ["recipe-groups", { recipe: named(/banana|broetchen|sauerteig/i) }], // titled ingredient groups
    ["shopping", { page: "shopping" }],
    ["plan", { page: "plan" }],
    ["what-to-cook", { page: "cook" }],
    ["stores", { page: "stores" }],
    ["shopping-plan", { page: "shopPlan" }],
    ["whats-new", { whatsNew: true }],
    ["setup", { setup: true }],
    ["import-dialog", { importRecipe: true }], // job list in the dialog
    ["plugin-settings-page", { page: "settings" }],
  ];
  for (const [name, start] of pages) {
    await openPage(start);
    await shot(`${tag}-${name}`);
    if (name === "recipe-groups") {
      // The ingredients (titled groups) lie below the fold on a phone.
      await page.locator(`${VIEW} .rz-gruppe-titel`).first().scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await shot(`${tag}-${name}-ingredients`);
    }
    if (name === "setup") {
      // Every step of the guide, as far as "Next" goes.
      for (let step = 2; step <= 4; step++) {
        const next = page
          .locator(`${VIEW} button`)
          .filter({ hasText: /^(Next|Weiter)$/ })
          .first();
        if (!(await next.isVisible().catch(() => false))) break;
        await next.click();
        await page.waitForTimeout(400);
        await shot(`${tag}-setup-step${step}`);
      }
    }
    // Close what stays open on top (the import dialog), so the next page is seen clean.
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
  }
  // The editor of a recipe with ingredient groups: open the recipe, then "Edit" from its toolbar or menu.
  await openPage({ recipe: named(/banana|broetchen|sauerteig/i) });
  const edit = async () => {
    const direct = page
      .locator(
        `${VIEW} button[aria-label="Edit"], ${VIEW} button[title="Edit"], ${VIEW} button[aria-label="Bearbeiten"], ${VIEW} button[title="Bearbeiten"]`,
      )
      .first();
    if (await direct.isVisible().catch(() => false)) return direct.click();
    await page
      .locator(`${VIEW} button[aria-label="More actions"], ${VIEW} button[aria-label="Weitere Aktionen"]`)
      .first()
      .click();
    await page
      .locator(`${VIEW} [role="menuitem"]`)
      .filter({ hasText: /^(Edit|Bearbeiten)/ })
      .first()
      .click();
  };
  await edit();
  await page.waitForTimeout(800);
  await shot(`${tag}-editor`);
  // The lower sections of the editor (steps, notes).
  await page.evaluate(() => {
    for (const el of document.querySelectorAll(".rz-root *"))
      if (el.scrollHeight > el.clientHeight + 50) el.scrollTop = el.scrollHeight;
  });
  await page.waitForTimeout(300);
  await shot(`${tag}-editor-bottom`);
  await page.evaluate(() => {
    for (const el of document.querySelectorAll(".rz-root *")) el.scrollTop = 0;
  });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await shootObsidianSettings(page, shot, out, tag);
  await page.evaluate(() => app.setting?.close());
  await page.waitForTimeout(800);
}

export async function shoot({ port, outDir, lang }) {
  const out = path.resolve(outDir);
  fs.mkdirSync(out, { recursive: true });
  for (const f of fs.readdirSync(out)) if (f.endsWith(".png")) fs.rmSync(path.join(out, f));

  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const page = browser
    .contexts()
    .flatMap((c) => c.pages())
    .find((p) => p.url().startsWith("app://obsidian.md"));
  if (!page) throw new Error("no Obsidian window");
  const errors = [];
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const loc = m.location();
    errors.push({ text: m.text(), where: loc.url ? `${loc.url}:${loc.lineNumber}` : "" });
  });
  page.on("pageerror", (e) => errors.push({ text: String(e), where: "pageerror", stack: e.stack ?? "" }));

  await ready(page, lang);
  await enablePlugin(page);

  // Desktop, light and dark.
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.evaluate(() => app.changeTheme("moonstone"));
  await round(page, out, "desktop-light");
  await page.evaluate(() => app.changeTheme("obsidian"));
  await round(page, out, "desktop-dark");

  // Phone-like: Obsidian's own mobile emulation (mobile CSS classes, Platform.isMobile = true after reload) at 390 px.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => app.emulateMobile(true)); // reloads the app window
  await page.waitForTimeout(1500);
  await ready(page, lang);
  await page.evaluate(() => app.changeTheme("moonstone"));
  const mobile = await page.evaluate(
    (id) => ({
      isMobile: app.isMobile,
      bodyPhone: document.body.classList.contains("is-phone"),
      loaded: !!app.plugins.plugins[id]?._loaded,
    }),
    ID,
  );
  console.log("mobile", JSON.stringify(mobile));
  await page.waitForTimeout(1500);
  await round(page, out, "phone-light");
  await page.evaluate(() => app.changeTheme("obsidian"));
  await round(page, out, "phone-dark");
  await page.evaluate(() => app.emulateMobile(false)); // leave the user data clean

  const failures = errors.filter((e) => !isIgnoredError(e));
  for (const e of failures)
    console.error(`${isPluginError(e) ? "plugin error" : "console error"}: ${e.text} ${e.where}`);
  console.log(`console errors: ${errors.length} (${failures.length} not ignored)`);
  await browser.close(); // only ends the CDP session; run.mjs stops the Obsidian process it started
  return { failed: failures.length };
}
