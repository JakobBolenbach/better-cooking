// The "Native interface" of Obsidian mobile 1.16 (#701): header buttons and bottom bar are native views above the page,
// which neither the emulation of `pnpm e2e` nor elementFromPoint knows. This round sets what Obsidian sets on a phone
// (body class and variables), puts boxes where the native views take the taps and checks that no control of the plugin
// meets one. The sizes of the boxes are assumptions (bottom bar 28 px above the edge, 56 px high); not a device test.
// Landscape has its own variables and boxes (a notched phone: nothing at the top, 47 px at the sides, 21 px at the bottom).
// env(safe-area-inset-*) cannot be set here: only the covering view, which reads Obsidian's variables, sees safe areas.
// It also checks the marker that hides the native views over cooking mode and the full-screen card (#714), by the rule
// read in Obsidian 1.16.2: a direct child of body with data-covers-native-chrome hides what its rectangle meets.
// While that marker is there the native views are hidden, so the layer takes their room (#730): its head and foot sit at
// the safe areas, not clear of the boxes, which are hidden meanwhile. The boxes show and count again as soon as the
// marker goes (drawer class, closed layer).
import {
  checkClear,
  checkCover,
  checkFirstFrame,
  checkRestored,
  checkRoom,
  checkUncovered,
  FALLBACK,
  FALLBACK_UNTEN,
  LANDSCAPE,
  simulate,
  UNTEN,
  watchFirstFrame,
} from "./nativeChecks.mjs";
import { BON, recipesFor } from "./pages.mjs";

const BARCODE_CARD = "Strichcode Muster";

/** Another tab in front of an open layer, or a sidebar beside it: the native views are back, and hidden again after. */
async function checkOtherTab(ctx, what, layer) {
  const { page } = ctx;
  await page.evaluate(async () => {
    window.bcBefore = app.workspace.activeLeaf;
    window.bcOther = app.workspace.getLeaf("tab");
    await window.bcOther.setViewState({ type: "empty", active: true });
  });
  await checkCover(ctx, `${what}, another tab in front`, false);
  await page.evaluate(() => {
    window.bcOther.detach();
    app.workspace.setActiveLeaf(window.bcBefore, { focus: true });
  });
  await checkCover(ctx, `${what}, back`, true);
  await checkRoom(ctx, layer);
  await page.evaluate(() => app.workspace.leftSplit.expand());
  await page.waitForTimeout(800); // the drawer slides in and pushes the view aside
  await checkCover(ctx, `${what}, sidebar open`, false);
  await page.evaluate(() => app.workspace.leftSplit.collapse());
  await page.waitForTimeout(800);
  await checkCover(ctx, `${what}, sidebar closed`, true);
  await checkRoom(ctx, layer);
}

/** A small phone has no notch, so nothing at the sides. */
const SMALL_LANDSCAPE = {
  ...LANDSCAPE,
  vars: { ...LANDSCAPE.vars, "--safe-area-inset-left": "0px", "--safe-area-inset-right": "0px" },
};

/** Turns the emulated phone, with the native interface of that orientation, runs `check` and turns it back. */
async function inLandscape({ page }, check, size = { width: 844, height: 390 }, native = LANDSCAPE) {
  const portrait = page.viewportSize() ?? { width: 390, height: 844 };
  try {
    await page.setViewportSize(size);
    await simulate(page, true, native);
    await check();
  } finally {
    await page.setViewportSize(portrait);
    await simulate(page, true);
  }
}

/** An invented barcode card in the cards note that the rounds before have created. */
async function addBarcodeCard({ page }) {
  await page.evaluate(async (name) => {
    const note = app.vault.getMarkdownFiles().find((f) => ["Loyalty cards", "Kundenkarten"].includes(f.basename));
    if (!note) throw new Error("no cards note");
    await app.vault.process(note, (text) =>
      text.includes(`## ${name}`) ? text : `${text.trimEnd()}\n\n## ${name}\n- Number: 4006381333931\n- Type: EAN-13\n`,
    );
  }, BARCODE_CARD);
}

/** The barcode in landscape (#715): whole px per module, at least 2, all of it and its number on the screen. */
async function checkBarcode({ page, problems, tag }) {
  const found = await page.evaluate(() => {
    const code = document.querySelector(".rz-kk-voll-code");
    const number = document.querySelector(".rz-kk-voll-nummer");
    if (!code || !number) return null;
    const r = code.getBoundingClientRect();
    const box = code.viewBox.baseVal;
    const corners = [r.left + 2, r.right - 2].flatMap((x) => [r.top + 2, r.bottom - 2].map((y) => [x, y]));
    const n = number.getBoundingClientRect();
    const head = [".rz-kk-voll-name", ".rz-kk-voll-zu"].map((s) => document.querySelector(s).getBoundingClientRect());
    const meets = (b) => r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
    return {
      overHead: head.filter(meets).length,
      module: Math.min(r.width / box.width, r.height / box.height),
      covered: corners.filter(([x, y]) => !code.contains(document.elementFromPoint(x, y))).length,
      dpr: devicePixelRatio,
      numberShown: n.height > 0 && n.top >= 0 && n.bottom <= innerHeight,
    };
  });
  console.log(`${tag}: barcode in landscape: ${JSON.stringify(found)}`);
  if (!found) return problems.push(`${tag}: barcode or number is missing`);
  const device = found.module * found.dpr;
  if (found.module < 2 || Math.abs(device - Math.round(device)) > 0.02)
    problems.push(`${tag}: barcode module is ${found.module} px, expected whole device pixels and at least 2 px`);
  if (found.overHead) problems.push(`${tag}: the barcode lies over the name or the cross`);
  if (found.covered) problems.push(`${tag}: ${found.covered} corners of the barcode are covered or off screen`);
  if (!found.numberShown) problems.push(`${tag}: the number under the barcode is not visible`);
}

async function openCard({ page, view }, button) {
  // Workaround for a bug that was there before #714: over the code (an svg with aria-label) Obsidian's tooltip code
  // throws `o.isShown is not a function` (#721). So the card is opened without the pointer; undo this with its fix.
  await page.mouse.move(0, 0);
  await button(page.locator(`${view} .rz-kk-knopf`)).dispatchEvent("click");
  await page.locator(".rz-kk-voll").waitFor({ state: "visible", timeout: 5000 });
  await page.waitForTimeout(600);
}

async function cardScreen(ctx) {
  const { page, shot, open } = ctx;
  await open({ page: "cards" });
  await watchFirstFrame(page, ctx.view, ".rz-kk-voll");
  await openCard(ctx, (cards) => cards.first());
  await checkFirstFrame(ctx, "full card");
  await shot("cards-qr-full");
  await checkCover(ctx, "full card", true);
  const card = { head: [".rz-kk-voll-zu"], foot: [".rz-kk-voll-knopf"] };
  await checkRoom(ctx, card);
  // A drawer shown as its own web view moves nothing in the page: only Obsidian's class tells.
  await checkUncovered(ctx, "full card", [".rz-kk-voll-zu", ".rz-kk-voll-knopf"]);
  // Turned to landscape (#715): the header stands beside the code, the cross and the switch stay clear.
  await inLandscape(ctx, async () => {
    await shot("cards-qr-full-landscape");
    await checkRoom(ctx, card);
  });
  await page.locator(".rz-kk-voll-zu").click();
  await addBarcodeCard(ctx);
  await openCard(ctx, (cards) => cards.filter({ hasText: BARCODE_CARD }));
  await inLandscape(ctx, async () => {
    await shot("cards-barcode-full-landscape");
    await checkRoom(ctx, { head: card.head });
    await checkBarcode(ctx);
  });
  // A very short landscape (a small phone): the code still keeps off the header.
  await inLandscape(
    ctx,
    async () => {
      await shot("cards-barcode-full-landscape-small");
      await checkRoom(ctx, { head: card.head });
      await checkBarcode(ctx);
    },
    { width: 568, height: 320 },
    SMALL_LANDSCAPE,
  );
  await page.keyboard.press("Escape");
  await checkCover(ctx, "full card closed", false);
  await checkRestored(ctx);
}

async function cookingFooter(ctx, recipe, unten = UNTEN) {
  const { page, view, shot, open } = ctx;
  await open({ recipe });
  await watchFirstFrame(page, view, ".rz-koch");
  await page
    .locator(`${view} button`)
    .filter({ hasText: /^(Cook|Kochen)$/ })
    .first()
    .click();
  await page.locator(".rz-koch-fuss").waitFor({ state: "visible", timeout: 5000 });
  await page.waitForTimeout(600); // cooking mode slides up
  await checkFirstFrame(ctx, "cooking mode");
  await shot("cooking");
  await checkCover(ctx, "cooking mode", true);
  const koch = {
    head: [".rz-koch-kopftext", ".rz-koch-kopf .rz-symbol", ".rz-koch-kopf .rz-knopf"],
    foot: [".rz-koch-fuss button"],
  };
  await checkRoom(ctx, koch);
  const moving = [".rz-koch-kopf .rz-symbol", ".rz-koch-fuss button"];
  await checkUncovered(ctx, "cooking mode", [".rz-koch-fuss button"], unten, moving);
  await inLandscape(ctx, async () => {
    await shot("cooking-landscape");
    await checkRoom(ctx, koch);
  });
  // The turn has put the portrait variables back; the fallback round wants its own again.
  if (unten === FALLBACK_UNTEN) await simulate(page, true, FALLBACK);
  await checkOtherTab(ctx, "cooking mode", koch);
  await page.locator(`${view} .rz-koch-kopf .rz-symbol`).click();
  await checkCover(ctx, "cooking mode closed", false);
  await checkRestored(ctx, unten);
}

/** A pasted bon up to the review; it is discarded, so nothing is saved and the next round starts clean. */
async function receiptFooter(ctx) {
  const { page, view, shot, open } = ctx;
  await open({ page: "receipts" });
  await page.locator(`${view} .rz-bon-text button`).click();
  await page.locator(`${view} textarea`).fill(BON);
  await page
    .locator(`${view} .rz-bon-seite .rz-knopf`)
    .filter({ hasText: /^(Read text|Text lesen)$/ })
    .click();
  await page.locator(".rz-bon-fuss").waitFor({ state: "visible", timeout: 10000 });
  await page.waitForTimeout(400);
  await shot("receipts-review");
  await checkClear(ctx, ".rz-bon-fuss button");
  await page.locator(".rz-bon-fuss button").first().click();
  const confirm = page.locator(".rz-bon-fuss .rz-knopf-gefahr");
  if (await confirm.isVisible()) await confirm.click();
  await page.locator(".rz-bon-fuss").waitFor({ state: "detached", timeout: 5000 });
}

/** The class without the variable: the measured bottom clearance is the one of the fallback, and the footer stays clear. */
async function fallbackRound(ctx, recipe) {
  const { page, view, problems, tag } = ctx;
  await simulate(page, true, FALLBACK);
  const found = await page.evaluate((v) => {
    const root = document.querySelector(`${v} .rz-root`);
    return {
      variable: getComputedStyle(document.body).getPropertyValue("--native-toolbar-clearance").trim(),
      unten: root ? root.style.getPropertyValue("--rz-unten") : "",
    };
  }, view);
  console.log(`${tag}: fallback: variable "${found.variable}", --rz-unten ${found.unten}`);
  if (found.variable) problems.push(`${tag}: fallback: the variable is still set (${found.variable})`);
  if (found.unten !== FALLBACK_UNTEN)
    problems.push(`${tag}: fallback: --rz-unten is ${found.unten}, expected ${FALLBACK_UNTEN}`);
  await cookingFooter({ ...ctx, shot: (name) => ctx.shot(`fallback-${name}`) }, recipe, FALLBACK_UNTEN);
}

/** Runs in the emulated phone, once per theme. `ctx`: { page, view, out, lang, problems, pluginId }. */
export async function checkNativeChrome({ page, view, out, lang, problems, pluginId }, tag) {
  const open = async (start) => {
    await page.evaluate(([id, s]) => app.plugins.plugins[id].open(s), [pluginId, start]);
    await page.waitForSelector(view, { state: "visible" });
    await page.waitForTimeout(800);
  };
  const shot = (name) => page.screenshot({ path: `${out}/${tag}-${name}.png` });
  const ctx = { page, view, problems, tag, open, shot };
  await simulate(page, true);
  try {
    const { plain } = recipesFor(lang);
    const steps = [cardScreen, (c) => cookingFooter(c, plain), receiptFooter, (c) => fallbackRound(c, plain)];
    for (const step of steps) {
      try {
        await step(ctx);
      } catch (e) {
        problems.push(`${tag}: ${e.message.split("\n")[0]}`);
      }
    }
  } finally {
    await simulate(page, false);
  }
}
