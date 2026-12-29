// Drives a running Obsidian over CDP: enables the plugin, opens its pages, takes screenshots.
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { pagesFor, recipesFor, requireNotes, shootEditor } from "./pages.mjs";
import { checkPickersInPopout } from "./receiptPicker.mjs";
import { checkReceiptDrop } from "./receiptDrop.mjs";
import { checkReceiptImage } from "./receiptImage.mjs";
import { checkSelectColors } from "./selectColors.mjs";
import { checkAssumedSteps } from "./assumedSteps.mjs";
import { checkAiRemoveInTab } from "./aiRemoveAsk.mjs";
import { sidewaysOverflow } from "./overflow.mjs";
import { checkNativeChrome } from "./nativeChrome.mjs";
import { isIgnoredError, isPluginError } from "./errors.mjs";

const ID = "better-cooking";
const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';

/** Clicks "Trust author and enable plugins" if Obsidian asks (first open of our throwaway vault); returns once it is gone. */
async function trustIfAsked(page) {
  // isVisible() does not wait (Playwright ignores its timeout), so poll: either the dialog shows up or plugins are
  // already allowed (a vault trusted before). A slow machine shows the dialog late.
  const trust = page.getByRole("button", { name: "Trust author and enable plugins" });
  for (let i = 0; i < 80; i++) {
    if (await trust.isVisible().catch(() => false)) {
      await trust.click();
      await trust.waitFor({ state: "hidden", timeout: 15000 }).catch(() => {});
      return;
    }
    if (await page.evaluate(() => app.plugins.isEnabled()).catch(() => false)) return;
    await page.waitForTimeout(250);
  }
}

/** Waits for the workspace, trusts our own throwaway vault and sets Obsidian's UI language (the plugin follows it on "auto"). */
export async function ready(page, lang) {
  await page.waitForFunction(() => window.app?.workspace?.layoutReady, null, { timeout: 30000 });
  await trustIfAsked(page);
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
 * Waits until the plugin is loaded, after ready() and after every reload. Obsidian loads a plugin the vault lists as
 * enabled by itself as soon as plugins are trusted (the "Trust author" click, or a vault trusted before). Loading it a
 * second time while that is still running fails ("Failed to load plugin", "Attempting to register an existing view
 * type", issue #277), more often the slower the machine is. The plugin registers its view once per onload (checked), so
 * the double load came from this harness. Hence: with plugins allowed, only wait (generously); only in restricted mode,
 * where nothing loads by itself, call setEnable(true). If nothing loads in the end, fail with a clear message.
 */
export async function waitForPlugin(page, what) {
  const status = await page.evaluate(async (id) => {
    const p = app.plugins;
    const wait = async (ok, ms) => {
      for (let t = 0; t < ms && !ok(); t += 250) await new Promise((r) => setTimeout(r, 250));
      return ok();
    };
    const loaded = () => !!p.plugins[id]?._loaded;
    const restrictedAtStart = !p.isEnabled();
    if (restrictedAtStart) {
      await wait(() => p.isEnabled(), 5_000); // the trust click may still be on its way
      if (!p.isEnabled()) await p.setEnable(true); // restricted mode off: this loads the enabled plugins
    }
    await wait(loaded, 90_000); // a cold start of a slow machine takes well over 10 s
    const pl = p.plugins[id];
    return {
      obsidian: navigator.userAgent.match(/obsidian\/([\d.]+)/)?.[1],
      restrictedAtStart,
      restrictedMode: !p.isEnabled(),
      loaded: !!pl?._loaded,
      version: pl?.manifest.version,
      recipes: app.vault.getMarkdownFiles().filter((f) => f.path.startsWith("Recipes/")).length,
    };
  }, ID);
  console.log(`status (${what})`, JSON.stringify(status));
  if (!status.loaded)
    throw new Error(
      `plugin did not load (${what}): restricted mode ${status.restrictedMode ? "still on" : "off"}, see dev/e2e/.run/obsidian.log`,
    );
}

/** Obsidian's settings: a popout window on desktop (Obsidian 1.15), a modal on mobile or when popouts are off. */
async function shootObsidianSettings(page, shot, out, tag, problems) {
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
  if (!popout && !modal) {
    // No settings shot at all: a shot of the main window under this name would pass for one.
    problems.push(`${tag}: Obsidian settings: neither a popout window nor a modal appeared`);
    return;
  }
  const target = popout ?? page;
  if (popout) {
    await popout.waitForLoadState().catch(() => {});
    // Headless windows start tiny; give the popout the size Obsidian asks for.
    await popout.setViewportSize({ width: 1000, height: 800 }).catch((e) => {
      problems.push(`${tag}: Obsidian settings: popout resize failed: ${e.message}`);
    });
  }
  const rows = target.locator(popout ? ".setting-item" : ".modal.mod-settings .setting-item");
  try {
    await rows.first().waitFor({ state: "visible", timeout: 15000 });
  } catch {
    problems.push(`${tag}: Obsidian settings: no .setting-item became visible in the ${popout ? "popout" : "modal"}`);
    return;
  }
  await target.waitForTimeout(1000);
  if (!popout) {
    await shot("obsidian-settings-tab");
    await checkAiRemoveInTab({ page, target: page, snap: shot, problems, tag });
    return;
  }
  const size = popout.viewportSize();
  if (!size || size.width < 600 || size.height < 400)
    problems.push(`${tag}: Obsidian settings: popout is only ${size?.width}x${size?.height}`);
  const file = path.join(out, `${tag}-obsidian-settings-tab.png`);
  await popout.screenshot({ path: file });
  console.log("shot", file, "(popout window)");
  await checkAiRemoveInTab({
    page,
    target: popout,
    problems,
    tag,
    snap: async (name) => popout.screenshot({ path: path.join(out, `${tag}-${name}.png`) }),
  });
}

/** One round of pages in the current size and theme. The screens themselves are listed in pages.mjs. */
async function round(page, out, tag, lang, problems) {
  const ctx = {
    page,
    view: VIEW,
    shot: async (name) => {
      const file = path.join(out, `${tag}-${name}.png`);
      await page.screenshot({ path: file });
      console.log("shot", file);
      // Nothing may reach past the scroller's right edge (a long title once did, #303; see overflow.mjs).
      const wide = await page.evaluate(sidewaysOverflow, VIEW);
      if (wide) problems.push(`horizontal overflow on ${tag}-${name} (${wide})`);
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
  // The one-time notice that offers the move into Better Cooking (ADR 0015) lies on top of the view for a while: dismissed, so it covers no control.
  await page.evaluate(() => document.querySelectorAll(".notice").forEach((n) => n.remove()));
  for (const { name, start, after } of pagesFor(lang)) {
    await openPage(start);
    await ctx.shot(name);
    await after?.(ctx);
    // Close what stays open on top (the import dialog), so the next page is seen clean.
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
  }
  await shootEditor(ctx, openPage, recipesFor(lang).groups);
  await shootObsidianSettings(page, ctx.shot, out, tag, problems);
  await page.evaluate(() => app.setting?.close());
  await page.waitForTimeout(800);
}

export async function shoot({ port, outDir, lang, runDir }) {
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
  const problems = []; // harness failures (a missing window, an empty settings tab): they fail the run like console errors
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const loc = m.location();
    errors.push({ text: m.text(), where: loc.url ? `${loc.url}:${loc.lineNumber}` : "" });
  });
  page.on("pageerror", (e) => errors.push({ text: String(e), where: "pageerror", stack: e.stack ?? "" }));

  await ready(page, lang);
  await waitForPlugin(page, "start");

  // Desktop, light and dark.
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.evaluate(() => app.changeTheme("moonstone"));
  // The pickers of the receipts page in a window of its own (a separate document), desktop only.
  try {
    await checkPickersInPopout({
      page,
      browser,
      shot: async (popout, name) => popout.screenshot({ path: path.join(out, `desktop-${name}.png`) }),
    });
  } catch (e) {
    console.error(`receipts picker in a popout window: ${e.message}`);
    problems.push(`receipts picker in a popout window: ${e.message}`);
  }
  // A file dragged from the system onto the import step and the purchase history: a real drag through the DevTools Protocol, desktop only.
  try {
    await checkReceiptDrop({
      page,
      runDir: runDir ?? path.dirname(out),
      shot: async (p, name) => p.screenshot({ path: path.join(out, `desktop-${name}.png`) }),
    });
  } catch (e) {
    console.error(`receipts drop from the system: ${e.message}`);
    problems.push(`receipts drop from the system: ${e.message}`);
  }
  // The picture route of the receipts page: the real decoders make the strips, the page offers the AI route (no AI is set up in the vault, nothing is sent).
  try {
    await checkReceiptImage({
      page,
      outDir: out,
      shot: async (p, name) => p.screenshot({ path: path.join(out, `desktop-${name}.png`) }),
    });
  } catch (e) {
    console.error(`receipts picture route: ${e.message}`);
    problems.push(`receipts picture route: ${e.message}`);
  }
  // The open list of a select box: option colors in every Obsidian theme, plugin mode and palette (#560).
  try {
    await checkSelectColors({ page });
  } catch (e) {
    console.error(`select box colors: ${e.message}`);
    problems.push(`select box colors: ${e.message}`);
  }
  await page.evaluate(() => app.changeTheme("moonstone"));
  // Steps the import added: "Show" and "That's right" on the recipe page (#733).
  const added = (tag) =>
    checkAssumedSteps({ page, view: VIEW, out, tag, lang, problems, pluginId: ID }).catch((e) => {
      console.error(`added steps (${tag}): ${e.message}`);
      problems.push(`added steps (${tag}): ${e.message}`);
    });
  await added("desktop-light");
  await round(page, out, "desktop-light", lang, problems);
  await page.evaluate(() => app.changeTheme("obsidian"));
  await round(page, out, "desktop-dark", lang, problems);
  // Phone-like: Obsidian's own mobile emulation (mobile CSS classes, Platform.isMobile = true after reload) at 390 px.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => app.emulateMobile(true)); // reloads the app window
  await page.waitForTimeout(1500);
  await ready(page, lang);
  await waitForPlugin(page, "after the mobile reload");
  await page.evaluate(() => app.changeTheme("moonstone"));
  const mobile = await page.evaluate(() => ({
    isMobile: app.isMobile,
    bodyPhone: document.body.classList.contains("is-phone"),
  }));
  if (!mobile.isMobile) problems.push("mobile emulation did not switch on");
  console.log("mobile", JSON.stringify(mobile));
  await page.waitForTimeout(1500);
  await added("phone-light");
  await round(page, out, "phone-light", lang, problems);
  await page.evaluate(() => app.changeTheme("obsidian"));
  await added("phone-dark");
  await round(page, out, "phone-dark", lang, problems);
  const native = { page, view: VIEW, out, lang, problems, pluginId: ID };
  await checkNativeChrome(native, "native-dark");
  await page.evaluate(() => app.changeTheme("moonstone"));
  await checkNativeChrome(native, "native-light");
  await page.evaluate(() => app.emulateMobile(false)); // leave the user data clean

  const failures = errors.filter((e) => !isIgnoredError(e));
  for (const e of failures)
    console.error(`${isPluginError(e) ? "plugin error" : "console error"}: ${e.text} ${e.where}`);
  for (const m of problems) console.error(`harness problem: ${m}`);
  console.log(
    `console errors: ${errors.length} (${failures.length} not ignored), harness problems: ${problems.length}`,
  );
  await browser.close(); // only ends the CDP session; run.mjs stops the Obsidian process it started
  return { failed: failures.length + problems.length };
}
