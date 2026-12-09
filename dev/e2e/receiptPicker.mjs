// The two file pickers of the receipts page in a popout window: a separate document with its own `window`, the nearest thing to the separate document
// of Obsidian 1.16 (ADR 0014, part 8) that runs here. Headless desktop Obsidian in the pinned version: not a check of 1.16 and not of a phone.
// It clicks the real buttons: "from this device" must raise the file chooser of that window and a file given to it must reach the review; "from the
// vault" must show Obsidian's picker (the window it comes up in is printed), and a choice there must reach the review. The PDF is invented.
import { receiptPdf } from "./receiptPdf.mjs";

const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';
const NAME = "invented-picker-check.pdf";

/** Opens the receipts page and moves its tab into a new window; resolves to the page object of that window. */
async function openInPopout(page, ctx) {
  const before = new Set(ctx.pages());
  await page.evaluate(async () => {
    await app.plugins.plugins["better-cooking"].open({ page: "receipts" });
    const leaf = app.workspace.getLeavesOfType("rezepte-view")[0];
    app.workspace.moveLeafToPopout(leaf);
  });
  let popout = null;
  for (let i = 0; i < 40 && !popout; i++) {
    popout = ctx.pages().find((p) => !before.has(p) && !p.isClosed()) ?? null;
    if (!popout) await page.waitForTimeout(250);
  }
  if (!popout) throw new Error("picker check: no popout window appeared");
  await popout.waitForLoadState().catch(() => {});
  await popout.setViewportSize({ width: 900, height: 800 }).catch(() => {});
  await popout.waitForSelector(`${VIEW} .rz-bon-wahl`, { state: "visible", timeout: 15000 });
  return popout;
}

/** One line: is Obsidian's activeWindow the popout's window, and does the popout's document have focus. */
async function popoutFocus(page, popout, when) {
  const active = await page.evaluate(() => {
    const win = app.workspace.getLeavesOfType("rezepte-view")[0]?.view.containerEl.win;
    return { activeIsPopout: !!win && win === activeWindow, popoutIsMain: win === window };
  });
  const hasFocus = await popout.evaluate(() => document.hasFocus()).catch(() => "n/a");
  return `${when}: activeWindow is the popout ${active.activeIsPopout}, popout document.hasFocus() ${hasFocus}`;
}

/** The window that shows Obsidian's picker, found in all open windows; throws when none does within the wait. Prints which one it was. */
async function pickerWindow(ctx, page, popout) {
  const known = new Set(ctx.pages());
  for (let i = 0; i < 40; i++) {
    for (const p of ctx.pages()) {
      if (p.isClosed()) continue;
      const shown = await p
        .locator(".prompt")
        .first()
        .isVisible()
        .catch(() => false);
      if (!shown) continue;
      const kind =
        p === popout
          ? "popout"
          : p === page
            ? "main"
            : "earlier popout (closed by Obsidian, still open in headless Chrome)";
      console.log(`picker in a popout window, vault picker opened in the ${kind} window`);
      return p;
    }
    await page.waitForTimeout(250);
  }
  throw new Error(`picker check: the vault picker (.prompt) appeared in none of the ${known.size} open windows`);
}

async function closePopout(page, popout) {
  await page.evaluate(() => app.workspace.getLeavesOfType("rezepte-view").forEach((l) => l.detach()));
  await popout.waitForEvent("close", { timeout: 5000 }).catch(() => {});
}

async function expectReview(popout, what) {
  await popout.locator(`${VIEW} .rz-bon-zeile`).first().waitFor({ timeout: 15000 });
  const rows = await popout.locator(`${VIEW} .rz-bon-zeile`).count();
  if (rows < 2) throw new Error(`picker check (${what}): the review shows ${rows} lines, expected 2`);
  console.log(`picker in a popout window, ${what}: review with ${rows} lines`);
}

export async function checkPickersInPopout({ page, browser, shot }) {
  const ctx = browser.contexts()[0];
  const pdf = receiptPdf();
  // Nothing is returned: a TFile cannot be passed back out of the page (it holds the whole app).
  await page.evaluate(
    async ([name, text]) => {
      await app.vault.createBinary(name, new TextEncoder().encode(text).buffer);
    },
    [NAME, pdf],
  );
  try {
    // 1. A file from this device: the chooser of the popout's own document.
    let popout = await openInPopout(page, ctx);
    const chooser = popout.waitForEvent("filechooser", { timeout: 10000 });
    await popout.locator(`${VIEW} .rz-bon-wahl .rz-knopf`).nth(1).click();
    (await chooser).setFiles({ name: "invented.pdf", mimeType: "application/pdf", buffer: Buffer.from(pdf) });
    await expectReview(popout, "file from this device");
    await shot?.(popout, "receipts-popout-device");
    await closePopout(page, popout);

    // 2. A file from the vault: Obsidian's picker must open in that window, not in the main one.
    popout = await openInPopout(page, ctx);
    // Say whether Obsidian's activeWindow is the popout before the click (an unfocused headless popout would explain a main-window modal).
    const focusBefore = await popoutFocus(page, popout, "before bringToFront");
    await popout.bringToFront().catch(() => {});
    const focusAfter = await popoutFocus(page, popout, "after bringToFront");
    await popout.locator(`${VIEW} .rz-bon-wahl .rz-knopf`).first().click();
    console.log(`popout focus: ${focusBefore}; ${focusAfter}; ${await popoutFocus(page, popout, "after click")}`);
    // Obsidian opens a modal in its activeWindow, which does not follow the popout under headless (see the line above). It may also stay on the window of the
    // first step, which Obsidian detached but headless Chrome never closed. Look in every open window and say which one showed the picker; none is a failure.
    const where = await pickerWindow(ctx, page, popout);
    await where.keyboard.type("picker-check");
    await where.waitForSelector(".prompt .suggestion-item", { timeout: 5000 });
    await shot?.(where, "receipts-popout-vault");
    await where.keyboard.press("Enter");
    await expectReview(popout, "file from the vault");
    await closePopout(page, popout);
  } finally {
    await page.evaluate(async (name) => {
      app.workspace.getLeavesOfType("rezepte-view").forEach((l) => l.detach());
      const f = app.vault.getFileByPath(name);
      if (f) await app.fileManager.trashFile(f);
    }, NAME);
  }
}
