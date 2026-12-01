// Drives a running Obsidian over CDP: enables the plugin, opens its pages, takes screenshots.
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { pagesFor, recipesFor, requireNotes, shootEditor } from "./pages.mjs";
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
    await shot("obsidian-settings-tab");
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

/** One round of pages in the current size and theme. The screens themselves are listed in pages.mjs. */
async function round(page, out, tag, lang) {
  const ctx = {
    page,
    view: VIEW,
    shot: async (name) => {
      const file = path.join(out, `${tag}-${name}.png`);
      await page.screenshot({ path: file });
      console.log("shot", file);
    },
  };
  const openPage = async (start) => {
    await page.evaluate(([id, s]) => app.plugins.plugins[id].open(s), [ID, start]);
    await page.waitForSelector(VIEW, { state: "visible" });
    await page.waitForTimeout(800);
  };
  await page.evaluate(() => {
    app.workspace.leftSplit?.collapse?.();
    app.workspace.rightSplit?.collapse?.();
  });
  await requireNotes(page, Object.values(recipesFor(lang)));
  for (const { name, start, after } of pagesFor(lang)) {
    await openPage(start);
    await ctx.shot(name);
    await after?.(ctx);
    // Close what stays open on top (the import dialog), so the next page is seen clean.
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
  }
  await shootEditor(ctx, openPage, recipesFor(lang).groups);
  await shootObsidianSettings(page, ctx.shot, out, tag);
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
  await round(page, out, "desktop-light", lang);
  await page.evaluate(() => app.changeTheme("obsidian"));
  await round(page, out, "desktop-dark", lang);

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
  await round(page, out, "phone-light", lang);
  await page.evaluate(() => app.changeTheme("obsidian"));
  await round(page, out, "phone-dark", lang);
  await page.evaluate(() => app.emulateMobile(false)); // leave the user data clean

  const failures = errors.filter((e) => !isIgnoredError(e));
  for (const e of failures)
    console.error(`${isPluginError(e) ? "plugin error" : "console error"}: ${e.text} ${e.where}`);
  console.log(`console errors: ${errors.length} (${failures.length} not ignored)`);
  await browser.close(); // only ends the CDP session; run.mjs stops the Obsidian process it started
  return { failed: failures.length };
}
