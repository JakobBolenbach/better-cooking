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

/**
 * Restricted mode off and the plugin on. Obsidian loads a plugin the vault lists as enabled by itself once plugins are
 * trusted (the "Trust author" click in ready(), or a vault that was trusted before). Loading it a second time while that
 * is still running fails ("Failed to load plugin", "Attempting to register an existing view type", issue #277), and it
 * does so more often the slower the machine is. The plugin registers its view only once per onload (checked), so the
 * double load came from this harness. Hence: wait for Obsidian's own load first, with generous timeouts, and call
 * setEnable/enablePluginAndSave only when nothing happened by itself.
 */
async function enablePlugin(page) {
  const status = await page.evaluate(async (id) => {
    const p = app.plugins;
    const wait = async (ok, ms) => {
      for (let t = 0; t < ms && !ok(); t += 250) await new Promise((r) => setTimeout(r, 250));
      return ok();
    };
    const loaded = () => !!p.plugins[id]?._loaded;
    // Obsidian starts the plugins itself: give it time, a cold start of a slow machine takes well over 10 s.
    if (!(await wait(loaded, 30_000))) {
      if (!p.isEnabled()) await p.setEnable(true); // restricted mode off: this loads the enabled plugins
      if (!(await wait(loaded, 30_000)) && !p.enabledPlugins.has(id)) await p.enablePluginAndSave(id);
      await wait(loaded, 30_000);
    }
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

/** Obsidian's settings: a popout window on desktop (Obsidian 1.15), a modal on mobile or when popouts are off. */
async function shootObsidianSettings(page, shot, out, tag) {
  const ctx = page.context();
  const before = new Set(ctx.pages());
  await page.evaluate((id) => {
    app.setting.open();
    app.setting.openTabById(id);
  }, ID);
  // Whichever shows up first: a new window (popout) or the modal in the main window. No guessing beforehand.
  let popout = null;
  let modal = false;
  for (let i = 0; i < 40 && !popout && !modal; i++) {
    popout = ctx.pages().find((p) => !before.has(p) && !p.isClosed()) ?? null;
    modal = await page
      .locator(".modal.mod-settings")
      .first()
      .isVisible()
      .catch(() => false);
    if (!popout && !modal) await page.waitForTimeout(250);
  }
  if (!popout) {
    await page.waitForTimeout(800);
    await shot("obsidian-settings-tab");
    if (!modal) console.warn("obsidian settings: no popout window and no modal appeared, shot of the main window");
    return;
  }
  await popout.waitForLoadState().catch(() => {});
  // Headless windows start tiny; give the popout the size Obsidian asks for.
  await popout.setViewportSize({ width: 1000, height: 800 }).catch(() => {});
  await popout.waitForSelector(".setting-item", { timeout: 15000 }).catch(() => {});
  await popout.waitForTimeout(1000);
  const file = path.join(out, `${tag}-obsidian-settings-tab.png`);
  await popout.screenshot({ path: file });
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
