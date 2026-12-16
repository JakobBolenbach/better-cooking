// The screens `pnpm e2e` photographs. To cover a screen you changed, add an entry to `pagesFor()`: a name, the argument
// of the plugin's open() and, if the screen needs a click or a scroll first, an `after` hook that takes more shots.
// `ctx` is { page, shot, view } (see shoot.mjs); `shot(name)` saves a screenshot of the window.
import { QR_TEXT, qrPng } from "./qrPicture.mjs";
import { checkAiRemoveInView } from "./aiRemoveAsk.mjs";
import { readReceiptPdf } from "./receiptPdf.mjs";
import { checkReceiptBatch } from "./receiptBatch.mjs";
import { checkReceiptRunSurvives } from "./receiptRunSurvives.mjs";
import { checkCookText } from "./cookText.mjs";

/** The recipes the shots use, by vault path and UI language. Fixed on purpose: a renamed fixture fails with a clear message. */
const RECIPES = {
  en: { plain: "Recipes/Focaccia.md", groups: "Recipes/Banana Bread.md" }, // groups: **Batter**, **Dry**, **Equipment**
  de: { plain: "Recipes/focaccia.md", groups: "Recipes/Bananenbrot.md" }, // from dev/e2e/fixtures/recipes-de/
};

export function recipesFor(lang) {
  return RECIPES[lang] ?? RECIPES.en;
}

/** Throws a clear message if a fixture note the shots depend on is not in the vault. */
export async function requireNotes(page, paths) {
  const have = await page.evaluate(() => app.vault.getMarkdownFiles().map((f) => f.path));
  const missing = paths.filter((p) => !have.includes(p));
  if (missing.length) throw new Error(`e2e fixture missing in the vault: ${missing.join(", ")}`);
}

/** The ingredients (titled groups) lie below the fold on a phone. */
async function scrollToIngredients({ page, shot, view }) {
  await page.locator(`${view} .rz-gruppe-titel`).first().scrollIntoViewIfNeeded({ timeout: 5000 });
  await page.waitForTimeout(300);
  await shot("recipe-groups-ingredients");
}

/**
 * REWE and EDEKA are ticks under "Chains to search" (#645): scroll to them, tap each tick (it shows the note on the user's own responsibility and waits for
 * the confirmation, no request) and look at the note; the tap on "Cancel" leaves the tick unticked, so nothing is kept on the device and nothing is asked of REWE or EDEKA.
 */
async function scrollToEdeka({ page, shot, view }) {
  for (const id of ["rewe", "edeka"]) {
    const tick = page.locator(`${view} [data-tick="${id}"]`);
    await tick.scrollIntoViewIfNeeded({ timeout: 5000 });
    // Both chains start unticked on a new device, whatever rows the note has, and ask; a tick that already holds (kept by the device) is only photographed.
    const asks = !(await tick.isChecked());
    if (asks) {
      await tick.click();
      await page.locator(`${view} [data-own-yes="${id}"]`).waitFor({ state: "attached", timeout: 5000 });
    }
    // The note goes to the middle of the view, not just into it: on a phone the navigation bar would otherwise cover it.
    await page.locator(`${view} [data-own-note="${id}"]`).evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(300);
    await shot(`stores-${id}`);
    if (asks) {
      await page.locator(`${view} [data-own-no="${id}"]`).click();
      if (await tick.isChecked()) throw new Error(`the tick of ${id} holds without the confirmation`);
    }
  }
}

/**
 * The card dialog in the real Obsidian reads a generated QR code from a picture (#413, ADR 0017): add card, the file input gets a PNG,
 * the number must become the text of the code and the type QR. This is the path no unit test reaches (canvas, createImageBitmap, activeDocument).
 * A second picture, light on dark, goes through the inverted run. Throws (the run fails) if the text does not arrive.
 */
async function readQrPicture({ page, shot, view }) {
  await page.locator(`${view} .rz-kk > div > .rz-knopf-haupt`).first().click();
  const dialog = page.locator(".rz-kk-datei").first();
  await dialog.waitFor({ state: "attached", timeout: 5000 });
  console.log(
    "QR picture: BarcodeDetector in this Obsidian:",
    await page.evaluate(() => typeof window.BarcodeDetector),
  );
  const number = page.locator(".rz-kk-felder .rz-feld input[type=text]").nth(1);
  for (const [name, o] of [
    ["qr-read", {}],
    ["qr-read-inverted", { invert: true }],
  ]) {
    await number.fill("");
    const buffer = await qrPng(page, QR_TEXT, o);
    await dialog.setInputFiles({ name: `${name}.png`, mimeType: "image/png", buffer });
    // the number field fills when the reader is done (the status line is the same text both times, so it cannot tell)
    for (
      let i = 0;
      i < 60 && // up to 15 s
      !(await number.inputValue());
      i++
    )
      await page.waitForTimeout(250);
    const got = await number.inputValue();
    if (got !== QR_TEXT)
      throw new Error(
        `QR picture (${name}): the dialog shows ${JSON.stringify(got)}, expected ${JSON.stringify(QR_TEXT)}`,
      );
    const type = await page.locator(".rz-kk-felder select").inputValue();
    if (type !== "qr") throw new Error(`QR picture (${name}): the type is ${type}, expected qr`);
    if (name === "qr-read") {
      await page.waitForTimeout(600); // the sheet slides up on a phone
      await shot("cards-qr-read");
    }
  }
  await showQrFull({ page, shot, view });
}

/**
 * Saves the read card, taps it and looks at the full screen (#436 review): the card name, the close cross, the toggle and the corners of the code must be inside the
 * window (on a phone the bar of the view and the navigation bar once seemed to cover them), then the cross closes it.
 */
async function showQrFull({ page, shot, view }) {
  // a photo as well, so that the full screen has the toggle at its foot (it sits where the bar of Obsidian mobile lies)
  await page
    .locator(".rz-kk-datei")
    .nth(1)
    .setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: await qrPng(page, QR_TEXT, {}) });
  await page.locator(".rz-kk-felder .rz-feld input[type=text]").first().fill(`Muster ${Date.now()}`); // every round adds one card to the same vault, so the name must be new;
  await page
    .locator(".rz-fenster button")
    .filter({ hasText: /^(Save|Speichern)$/ })
    .click();
  await page.locator(".rz-fenster").waitFor({ state: "detached", timeout: 5000 });
  await page.locator(`${view} .rz-kk-knopf`).first().click();
  const full = page.locator(".rz-kk-voll");
  await full.waitFor({ state: "visible", timeout: 5000 });
  await page.waitForTimeout(400);
  await shot("cards-qr-full");
  const inWindow = await page.evaluate(() => {
    const out = [];
    // The toggle at the foot (only a card with code and photo has one) and the four corners of the code and the edges of the toggle: a bar of Obsidian lies over the bottom.
    for (const [sel, probe] of [
      [".rz-kk-voll-name", "center"],
      [".rz-kk-voll-zu", "center"],
      [".rz-kk-voll-qr", "corners"],
      [".rz-kk-voll-knopf", "edges"], // a pill: its corners are not part of its shape
    ]) {
      const el = document.querySelector(sel);
      const r = el?.getBoundingClientRect();
      if (!r) {
        out.push(`${sel} missing`);
        continue;
      }
      const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
      const points = [[cx, cy]];
      if (probe === "corners")
        points.push(
          [r.left + 2, r.top + 2],
          [r.right - 2, r.top + 2],
          [r.left + 2, r.bottom - 2],
          [r.right - 2, r.bottom - 2],
        );
      if (probe === "edges") points.push([r.left + 4, cy], [r.right - 4, cy], [cx, r.top + 2], [cx, r.bottom - 2]);
      const by = [];
      const covered = points.filter(([x, y]) => {
        const top = document.elementFromPoint(x, y);
        if (top && !el.contains(top)) by.push(`${top.tagName}.${String(top.className).split(" ")[0]}`);
        return !top || !el.contains(top);
      }).length;
      if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth || covered)
        out.push(
          `${sel} ${[r.left, r.top, r.right, r.bottom].map(Math.round)} (covered points: ${covered} by ${[...new Set(by)].join(", ")})`,
        );
    }
    return out;
  });
  if (inWindow.length) throw new Error(`QR full screen: not fully visible or covered: ${inWindow.join("; ")}`);
  await page.locator(".rz-kk-voll-zu").click();
  await full.waitFor({ state: "detached", timeout: 5000 });
}

/** Every step of the first-start guide: "Next" up to the step with the three ways, then "just look around" to the last step. */
async function shootSetupSteps({ page, shot, view }) {
  const next = page.locator(`${view} button`).filter({ hasText: /^(Next|Weiter)$/ });
  for (let step = 2; step <= 4; step++) {
    if (
      !(await next
        .first()
        .isVisible()
        .catch(() => false))
    )
      break;
    await next.first().click();
    await page.waitForTimeout(400);
    await shot(`setup-step${step}`);
  }
  // The last step has no "Next": the third card ("look around") leads to the closing page with .rz-setup-unter.
  const look = page.locator(`${view} .rz-setup-karte`).last().locator("button");
  if (!(await look.isVisible().catch(() => false)))
    throw new Error("setup: the step with the three ways was not reached");
  await look.click();
  await page.waitForTimeout(400);
  await shot("setup-done");
}

/** The explanation "How video reading works" (seven headings .rz-setup-unter): settings > "AI and import" > its row. */
async function openVideoHelp({ page, shot, view }) {
  await page.locator(`${view} [data-row="ai"]`).click();
  await page.waitForTimeout(400);
  await shot("settings-ai");
  await checkAiRemoveInView({ page, shot, view });
  await page.locator(`${view} [data-row="video"]`).click();
  await page.waitForTimeout(400);
  await shot("video-help");
  // The page is long: the lower sections too.
  await page.locator(`${view} .rz-video-hilfe section`).last().scrollIntoViewIfNeeded({ timeout: 5000 });
  await page.waitForTimeout(300);
  await shot("video-help-bottom");
}

/** Opens the disclosure "Other options" (the variants and the mode of the plan sit one level deeper since #647). */
async function openOptions({ page, view }) {
  const d = page.locator(`${view} .rz-sp-optionen`);
  if ((await d.count()) === 0) return;
  if (!(await d.evaluate((el) => el.open))) {
    await d.locator("summary").click();
    await page.waitForTimeout(300);
  }
}

/** The variants inside "Other options" (ADR 0016), when the example list has more than one: a shot, a tap on the first one, a shot (the number is kept in this vault's local storage only). */
async function shootVariants({ page, shot, view }) {
  await openOptions({ page, view });
  const buttons = page.locator(`${view} .rz-sp-variante`);
  if ((await buttons.count()) < 2) return;
  await buttons.first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  // The pressed one is the default (or the number kept by an earlier mode); it is tapped again at the end so the shots after this one show the same plan in every mode.
  const before = await buttons.evaluateAll((els) => els.findIndex((el) => el.getAttribute("aria-pressed") === "true"));
  await shot("shopping-plan-variants");
  await buttons.first().click();
  await page.waitForTimeout(400);
  if ((await buttons.first().getAttribute("aria-pressed")) !== "true")
    throw new Error("the tapped variant is not pressed");
  await shot("shopping-plan-variants-tapped");
  if (before > 0) {
    await buttons.nth(before).click();
    await page.waitForTimeout(400);
  }
}

/**
 * A plan with one store that is not on the route (#660): the throwaway Stores note gets a place and one REWE stop with a position (the plan then plans a trip),
 * Aldi Nord stays without one. The mark "Not on the route" has its button, which opens Stores & prices at the row of that chain. The note is put back afterwards.
 */
async function shootOffRoute({ page, shot, view }) {
  // No request to REWE can start from this step: the market number is invalid on purpose, the step only opens the plan page (no tap on "Plan"), and it refuses to
  // run on a device that confirmed the price fetch or switched the automatic fetch on (the throwaway vault of this run has neither).
  const armed = await page.evaluate(
    () =>
      !!app.loadLocalStorage("better-cooking-fetch-confirmed") || !!app.loadLocalStorage("better-cooking-fetch-auto"),
  );
  if (armed)
    throw new Error("the price fetch is confirmed or automatic on this device: the off-route step would not be safe");
  const before = await storesNote(page);
  const de = /^## (Filialen|Preise)/m.test(before.text);
  const keys = de ? ["ort", "ort-koordinaten", "umkreis"] : ["place", "place-coordinates", "radius"];
  const yes = de ? "ja" : "yes";
  const branches = `## ${de ? "Filialen" : "Branches"}\n\n| ${de ? "Kette | Filiale | Adresse | Koordinaten | Id | Nutzen" : "Chain | Store | Address | Coordinates | Id | Use"} |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi |  |  |  | ${yes} |\n| REWE | REWE Teststadt | Weg 1, 50667 Köln | 50.94000, 6.96000 | 0000000 | ${yes} |\n\n`;
  const front = `---\n${keys[0]}: Köln\n${keys[1]}: [50.94, 6.96]\n${keys[2]}: 15\n---\n`;
  await page.evaluate(
    async ([path, text]) => {
      const f = app.vault.getAbstractFileByPath(path);
      await app.vault.process(f, () => text);
    },
    [
      before.path,
      front +
        before.text
          // The note's own table of stops is replaced by two: Aldi Nord without a position, REWE with one.
          .replace(/^## (Branches|Filialen)\n[\s\S]*?(?=^## )/m, "")
          .replace(/^## (Prices|Preise)\n/m, (h) => branches + h)
          // REWE is far cheaper for what it sells, so the plan goes there and to Aldi Nord.
          .replace(/^(\| Rewe \| [^|]+\|[^|]*\| )[\d.]+( \|)/gm, "$10.01$2"),
    ],
  );
  try {
    // Which plan comes first depends on the prices and the trip, so the variants are tapped until the plan shown has a store that is not on the route.
    await openOptions({ page, view });
    const buttons = page.locator(`${view} .rz-sp-variante`);
    const fix = page.locator(`${view} [data-sp-fix]`).first();
    for (let i = 0; (await fix.count()) === 0 && i < (await buttons.count()); i++) {
      await buttons.nth(i).click();
      await page.waitForTimeout(400);
    }
    await fix.waitFor({ state: "attached", timeout: 5000 });
    await fix.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(300);
    await shot("shopping-plan-off-route");
    await fix.click();
    await page.locator(`${view} [data-near-stops]`).waitFor({ state: "attached", timeout: 8000 });
    await page.waitForTimeout(400);
    await shot("shopping-plan-off-route-fixed");
  } finally {
    await page.evaluate(
      async ([path, text]) => {
        const f = app.vault.getAbstractFileByPath(path);
        await app.vault.process(f, () => text);
      },
      [before.path, before.text],
    );
  }
}

/** The sheet of the first row that is a mixed buy (the row carries `data-parts`, so the shot opens that line on purpose, #647); false when the plan shown has none. */
async function openMixSheet({ page, view }) {
  const row = page.locator(`${view} [data-sp-row][data-parts]`).first();
  if ((await row.count()) === 0) return false;
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await page.locator(".rz-preis-blatt .rz-sp-teile").waitFor({ timeout: 5000 });
  return true;
}

/** The mix of two pack sizes ("1 x 500 g + 1 x 250 g") of the example list: its parts with their prices in the sheet of a row, in the real Obsidian. */
async function shootMix({ page, shot, view }) {
  await shootVariants({ page, shot, view });
  // The mix is bought in one store; which variant is shown first depends on the prices (ADR 0016, P4 and P1 of 07.12.2026, and a product rejected in an
  // earlier mode), so the variants are tapped until the plan shown has a mixed buy.
  const buttons = page.locator(`${view} .rz-sp-variante`);
  let found = await openMixSheet({ page, view });
  for (let i = 0; i < (await buttons.count()) && !found; i++) {
    await buttons.nth(i).click();
    await page.waitForTimeout(400);
    found = await openMixSheet({ page, view });
  }
  if (!found) throw new Error("no variant has a mixed buy");
  await page.waitForTimeout(300);
  await shot("shopping-plan-mix");
}

/** The sheet of the first plain line (no mix) that has a product choice: the one the shot rejects, so the mix stays for the next round of shots. */
async function openChoiceSheet({ page, view }) {
  const rows = page.locator(`${view} [data-sp-row]:not([data-parts])`);
  const sheet = page.locator(".rz-preis-blatt");
  for (let i = 0; i < (await rows.count()); i++) {
    await rows.nth(i).scrollIntoViewIfNeeded();
    await rows.nth(i).click();
    await sheet.waitFor({ timeout: 5000 });
    if ((await sheet.locator(".rz-sp-wahlzeile button").count()) > 0) return;
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
  }
  throw new Error("no plain line has a product choice");
}

/** A tap on "Not this product" in the sheet: the product is written as rejected, the sheet closes and a bar offers to take it back (the throwaway vault only). */
async function rejectFirstProduct({ page, shot, view }) {
  await shootMix({ page, shot, view });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await openChoiceSheet({ page, view });
  await page.locator(".rz-preis-blatt .rz-sp-wahlzeile button").first().click();
  await page.locator(`${view} .rz-plan-rueckgaengig`).waitFor({ timeout: 5000 });
  await page.waitForTimeout(300);
  await shot("shopping-plan-rejected");
}

/**
 * The two states that print the full recipe name on a phone (the chip itself ends in "..."): the filter note and the
 * question "remove the recipe". Both for the recipe with the longest title (a caption), then back to the plain list.
 */
async function shootRecipeNameStates({ page, shot, view }) {
  const chips = page.locator(`${view} .rz-ek-rezept`);
  const lengths = await chips.evaluateAll((els) =>
    els.map((el) => el.querySelector(".rz-ek-chip")?.textContent?.length ?? 0),
  );
  const at = lengths.indexOf(Math.max(...lengths));
  await chips.nth(at).locator(".rz-ek-chip").click();
  await page.waitForTimeout(400);
  await shot("shopping-filter");
  await page.locator(`${view} .rz-ek-filter button`).click();
  await chips.nth(at).locator(".rz-ek-weg").click();
  await page.locator(`${view} .rz-ek-frage`).waitFor({ timeout: 5000 });
  await page.waitForTimeout(400);
  await shot("shopping-remove-question");
  await page.locator(`${view} .rz-ek-frage-knoepfe button`).last().click();
}

/**
 * The shopping list by store (#646): the sort "By store" next to the plan line, the sections with prices, and the sheet of a price (closed with Esc). The sort is
 * remembered per device, so it is set back to the categories at the end and the other shots of the list are not affected.
 */
async function shootByStore({ page, shot, view }) {
  const chip = (name) =>
    page.locator(`${view} .rz-ek-sortschalter button`).filter({ hasText: new RegExp(`^(${name})$`) });
  await page.locator(`${view} .rz-ek-planzeile`).waitFor({ timeout: 10000 });
  await chip("By store|Nach Laden").click();
  await page.locator(`${view} .rz-ek-laden-kopf`).first().waitFor({ timeout: 5000 });
  await page.waitForTimeout(400);
  await shot("shopping-by-store");
  const price = page.locator(`${view} .rz-ek-preis`).first();
  await price.click();
  await page.locator(`${view} .rz-fenster`).waitFor({ timeout: 5000 });
  await page.waitForTimeout(300);
  await shot("shopping-by-store-sheet");
  await page.keyboard.press("Escape");
  await page.locator(`${view} .rz-fenster`).waitFor({ state: "detached", timeout: 5000 });
  if (!(await page.locator(`${view} .rz-ek-planzeile`).isVisible())) throw new Error("Esc closed more than the sheet");
  await chip("By category|Nach Kategorie").click();
  await page.waitForTimeout(300);
}

/** An invented REWE bon (nothing real): pasted into the page "Receipts", read, checked in the review and saved; the note must exist in the vault with the marker. */
const BON = [
  "REWE Markt GmbH",
  "Beispielweg 1",
  "EUR",
  "KIWI GOLD                     3,16 B",
  "  4 Stk x                     0,79",
  "BROT DUNKEL                   2,49 B",
  "SUMME            EUR          5,65",
  "Geg. BAR         EUR          5,65",
  "Datum:   04.12.2026",
  "Uhrzeit: 12:34:56 Uhr",
].join("\n");

/** The path and text of the Stores note of the throwaway vault. */
const storesNote = (page) =>
  page.evaluate(async () => {
    const f = app.vault.getMarkdownFiles().find((x) => /(^|\/)(Stores|Läden)\.md$/.test(x.path));
    return { path: f.path, text: await app.vault.cachedRead(f) };
  });

/** A stop of REWE in use, so that the price book box of the review is on (ADR 0014, part 6); the rest of the note stays. */
async function addReweStop(page) {
  await page.evaluate(async () => {
    const f = app.vault.getMarkdownFiles().find((x) => /(^|\/)(Stores|Läden)\.md$/.test(x.path));
    await app.vault.process(f, (t) =>
      t.replace(/^(\| Aldi Nord \|.*)$/m, "$1\n| REWE | REWE Teststadt |  |  |  | yes |"),
    );
  });
}

/** #509: in the real Obsidian a ticked box is in the plugin's accent (Obsidian's own checkbox ignores accent-color) and a select box shows an arrow, also in the plugin's other mode. */
async function checkFormControls({ page, shot, view }) {
  const read = () =>
    page.evaluate((v) => {
      const host = document.querySelector(v);
      const root = host.closest(".rz-root") ?? host.querySelector(".rz-root") ?? host;
      const probe = document.createElement("span");
      probe.style.color = getComputedStyle(root).getPropertyValue("--k-akzent");
      root.appendChild(probe);
      const accent = getComputedStyle(probe).color;
      probe.remove();
      const box = host.querySelector(".rz-haken-zeile input:checked");
      const sel = host.querySelector("select.dropdown");
      return {
        theme: root.getAttribute("data-rz-theme"),
        accent,
        box: box ? getComputedStyle(box).backgroundColor : null,
        arrow: sel ? getComputedStyle(sel).backgroundImage : null,
        selects: host.querySelectorAll("select").length,
        plain: host.querySelectorAll("select:not(.dropdown)").length,
      };
    }, view);
  const a = await read();
  if (!a.box || a.box !== a.accent) throw new Error(`a ticked box is not in the accent: ${JSON.stringify(a)}`);
  if (!a.arrow || a.arrow === "none" || !a.selects || a.plain)
    throw new Error(`a select box has no arrow or lacks the dropdown class: ${JSON.stringify(a)}`);
  // The plugin's mode against Obsidian's theme: the arrow is the plugin's own, so it follows the plugin's mode.
  const other = a.theme === "dunkel" ? "hell" : "dunkel";
  await page.evaluate(
    ([v, t]) => {
      const host = document.querySelector(v);
      (host.closest(".rz-root") ?? host.querySelector(".rz-root") ?? host).setAttribute("data-rz-theme", t);
    },
    [view, other],
  );
  const b = await read();
  if (!b.arrow || b.arrow === "none" || b.arrow === a.arrow)
    throw new Error(`the arrow does not follow the plugin's mode: ${a.theme} / ${b.theme}`);
  await shot(`receipts-review-mixed-${b.theme}`);
  await page.evaluate(
    ([v, t]) => {
      const host = document.querySelector(v);
      (host.closest(".rz-root") ?? host.querySelector(".rz-root") ?? host).setAttribute("data-rz-theme", t);
    },
    [view, a.theme],
  );
}

/** The price book feed: the Kiwi line gets an item and a pack and is confirmed as regular price; after Save the Stores note has its row with the link and every other line is as it was. */
async function feedPriceBook({ page, shot, view }, before) {
  const line = page.locator(`${view} .rz-bon-zeile`).first();
  const box = page.locator(`${view} .rz-haken-zeile input`).first();
  await page.locator(`${view} .rz-haken-zeile input:not([disabled])`).first().waitFor({ timeout: 5000 });
  // The line is a reading row (#514): tap it to open its fields (a line with a problem starts open).
  const reading = line.locator(".rz-bon-lesen");
  if ((await reading.getAttribute("aria-expanded")) !== "true") await reading.click();
  if (!(await box.isChecked())) throw new Error("the price book box is not on although a stop of REWE is in use");
  await line.locator('input[type="text"]').nth(4).fill("Kiwi");
  await line.locator('input[type="text"]').nth(5).fill("1");
  await line.locator(".rz-bon-haken").check();
  await page
    .locator(`${view} .rz-bon-seite .rz-knopf`)
    .filter({ hasText: /^(Confirm marked lines as regular price|Markierte als Normalpreis bestätigen)$/ })
    .click();
  await page.locator(`${view} .rz-bon-preisbuch`).waitFor({ timeout: 5000 });
  await shot("receipts-price-book");
  await page.locator(`${view} .rz-bon-fuss .rz-knopf-haupt`).click();
  await page.locator(`${view} .rz-hinweis-ok`).waitFor({ timeout: 10000 });
  await shot("receipts-fed");
  const after = await storesNote(page);
  const added = after.text.split("\n").filter((l) => l.includes("REWE Teststadt") && l.includes("Kiwi"));
  // The run saves the same bon once per round (light, dark, phone); an identical receipt of the same day adds its own row (ADR 0014: the lowest price counts).
  const link = /(receipt|Kassenbon) \[\[2026-12-04 REWE [0-9a-f]{6,8}( \d+)?\]\]/;
  if (!added.length || !added.every((l) => link.test(l)))
    throw new Error(`the price book row of the receipt is missing or wrong: ${added.join(" / ")}`);
  const rest = (t) => t.split("\n").filter((l) => !(l.includes("REWE Teststadt") && l.includes("Kiwi")));
  const old = rest(before.text);
  if (rest(after.text).join("\n") !== old.join("\n"))
    throw new Error("the feed changed a line of the Stores note that is not its own");
  console.log("price book row:", added[added.length - 1]);
}

/** #514: a line opens on a tap (fields appear, the row says it is expanded) and closes again; the shot shows the first line open. */
async function openLineShot({ page, shot, view }) {
  const first = page.locator(`${view} .rz-bon-zeile`).first();
  const reading = first.locator(".rz-bon-lesen");
  const field = first.locator('input[type="text"]').first();
  const toggle = async (open) => {
    if (((await reading.getAttribute("aria-expanded")) === "true") !== open) await reading.click();
    await field.waitFor({ state: open ? "visible" : "hidden", timeout: 3000 });
  };
  await toggle(true); // a first line that starts open stays as it is
  await page.waitForTimeout(350);
  await shot("receipts-review-open");
  await toggle(false);
  await openHeadShot({ page, shot, view });
}

/** #538: the head opens on its pencil and shows the date and the time as the system pickers, filled with the read values; the shot shows them in Obsidian. */
async function openHeadShot({ page, shot, view }) {
  const head = page.locator(`${view} .rz-bon-kopfzeile`);
  const pencil = head.locator(".rz-bon-kopfzeile-zeile .rz-symbol");
  if ((await pencil.getAttribute("aria-expanded")) !== "true") await pencil.click();
  const date = head.locator('input[type="date"]');
  const time = head.locator('input[type="time"]');
  await date.waitFor({ state: "visible", timeout: 3000 });
  const [d, t] = [await date.inputValue(), await time.inputValue()];
  if (d !== "2026-12-04" || t !== "12:34")
    throw new Error(`the head pickers show ${d} / ${t}, expected 2026-12-04 / 12:34`);
  await page.waitForTimeout(350);
  await shot("receipts-review-head-open");
  await pencil.click();
}

async function readReceiptText(ctx) {
  const { page, shot, view } = ctx;
  await addReweStop(page);
  const before = await storesNote(page);
  await page.locator(`${view} .rz-bon-text button`).click();
  await page.locator(`${view} textarea`).fill(BON);
  await page
    .locator(`${view} .rz-bon-seite .rz-knopf`)
    .filter({ hasText: /^(Read text|Text lesen)$/ })
    .click();
  await page.locator(`${view} .rz-bon-zeile`).first().waitFor({ timeout: 10000 });
  await shot("receipts-review");
  await openLineShot(ctx);
  await checkFormControls(ctx);
  await feedPriceBook(ctx, before);
  const files = await page.evaluate(() => app.vault.getMarkdownFiles().map((f) => f.path));
  const note = files.find((f) => /\/2026\/2026-12-04 REWE [0-9a-f]{6}\.md$/.test(f));
  if (!note)
    throw new Error(
      `receipt note missing in the vault: ${files.filter((f) => /Receipts|Kassenbons/.test(f)).join(", ")}`,
    );
  const head = await page.evaluate((path) => app.vault.cachedRead(app.vault.getFileByPath(path)), note);
  if (!head.startsWith("---\nbetter-cooking: receipt\n"))
    throw new Error(`the marker is not the first key: ${head.slice(0, 80)}`);
  console.log("receipt note:", note);
  await shot("receipts-saved");
  await checkReceiptBatch(ctx);
  await checkReceiptRunSurvives(ctx);
  await readReceiptPdf({ page });
}

/** The section "Items" of the history (ADR 0014 part 10): the list has rows, a tap opens one item with its purchases (each opens a receipt note), the back button leads to the history again and the focus is on the row. */
async function checkReceiptItems({ page, shot, view }) {
  const rows = page.locator(`${view} button.rz-art-zeile`);
  await rows.first().waitFor({ timeout: 15000 });
  const heading = () => page.locator(`${view} h1`).innerText();
  const historyTitle = await heading();
  await rows.first().scrollIntoViewIfNeeded();
  await shot("receipt-items");
  const key = await rows.first().getAttribute("data-item");
  await rows.first().click();
  await page.locator(`${view} button.rz-art-kauf`).first().waitFor({ timeout: 5000 });
  if ((await heading()) === historyTitle) throw new Error("the item view still shows the title of the history");
  if ((await page.locator(`${view} button.rz-vl-bon`).count()) !== 0)
    throw new Error("the history list is shown in the item view");
  await shot("receipt-item");
  await page.locator(`${view} .rz-ue-titelzeile button`).first().click();
  await page.locator(`${view} button.rz-art-zeile`).first().waitFor({ timeout: 5000 });
  if ((await heading()) !== historyTitle) throw new Error("back from an item does not show the history");
  // The focus is set by an effect after the row is drawn: wait for it, do not read it at once.
  await page
    .waitForFunction((k) => document.activeElement?.getAttribute("data-item") === k, key, { timeout: 3000 })
    .catch(async () => {
      const at = await page.evaluate(() => `${document.activeElement?.tagName}.${document.activeElement?.className}`);
      throw new Error(`the focus is not on the item row after back (${at} instead of ${key})`);
    });
  console.log("history items: opened and closed", key);
}

/** The history reads the receipts the steps before saved (marked notes in the vault): it counts the same number of purchases, month and store carry the same sum, and the deposit stands on its own. */
async function checkReceiptHistory({ page, shot, view }) {
  const marked = await page.evaluate(async () => {
    let n = 0;
    for (const f of app.vault.getMarkdownFiles())
      if ((await app.vault.cachedRead(f)).startsWith("---\nbetter-cooking: receipt\n")) n++;
    return n;
  });
  await page.locator(`${view} .rz-vl-pfand`).waitFor({ timeout: 15000 });
  const seen = await page.locator(`${view} .rz-vl-summe .rz-leise`).innerText();
  if (Number(/\d+/.exec(seen)?.[0]) !== marked)
    throw new Error(`the history counts "${seen}", the vault holds ${marked} receipts`);
  const [month, store] = await Promise.all(
    [0, 1].map((i) => page.locator(`${view} .rz-vl-gruppe`).nth(i).locator(".rz-vl-wert").allInnerTexts()),
  );
  if (month.join() !== store.join()) throw new Error(`month ${month} and store ${store} differ`);
  console.log("history:", seen, month.join(" "));
  await shot("receipt-history");
  // The list "Purchases" has one row per purchase of the year (all receipts of this run are of 2026), newest first.
  const rows = page.locator(`${view} button.rz-vl-bon`);
  if ((await rows.count()) !== marked)
    throw new Error(`the list shows ${await rows.count()} purchases, the vault holds ${marked}`);
  await rows.last().scrollIntoViewIfNeeded();
  await shot("receipt-history-list");
  await checkReceiptItems({ page, shot, view });
  // The year switch: a receipt of the year before is there for a moment; one tap back shows it (no running month in it), one tap forward is the year again.
  const oldPath = "Privat/Kassenbons/2025/2025-12-04 REWE e2e2025.md";
  await page.evaluate(async (path) => {
    const src = app.vault.getMarkdownFiles().find((f) => /\/2026\/2026-12-04 REWE/.test(f.path));
    const copy = (await app.vault.cachedRead(src))
      .replaceAll("2026-12-04", "2025-12-04")
      .replace(/dedup: .*/, "dedup: e2e2025");
    await app.vault.createFolder("Privat/Kassenbons/2025").catch(() => undefined);
    await app.vault.create(path, copy);
  }, oldPath);
  try {
    const prev = page.locator(`${view} button[aria-label^="Previous year"]`);
    await prev.waitFor({ timeout: 15000 });
    await prev.click();
    await page.locator(`${view} .rz-vorzurueck-wert`).getByText("2025", { exact: true }).waitFor({ timeout: 5000 });
    if ((await page.locator(`${view} .rz-vl-jetzt`).count()) !== 0) throw new Error("a month is in the accent in 2025");
    await shot("receipt-history-year");
    await page.locator(`${view} button[aria-label^="Next year"]`).click();
    await page.locator(`${view} .rz-vorzurueck-wert`).getByText("2026", { exact: true }).waitFor({ timeout: 5000 });
  } finally {
    await page.evaluate((path) => app.vault.delete(app.vault.getAbstractFileByPath(path)), oldPath);
  }
}

export function pagesFor(lang) {
  const r = recipesFor(lang);
  return [
    { name: "overview", start: { page: "overview" } }, // with the "Imports" section (two jobs written by setupVault)
    { name: "recipe", start: { recipe: r.plain } },
    { name: "recipe-groups", start: { recipe: r.groups }, after: scrollToIngredients },
    { name: "shopping", start: { page: "shopping" }, after: shootRecipeNameStates },
    { name: "shopping-by-store", start: { page: "shopping" }, after: shootByStore },
    { name: "cards", start: { page: "cards" }, after: readQrPicture },
    { name: "receipts", start: { page: "receipts" }, after: readReceiptText },
    { name: "receipt-history", start: { page: "receiptHistory" }, after: checkReceiptHistory },
    { name: "plan", start: { page: "plan" } },
    { name: "what-to-cook", start: { page: "cook" }, after: checkCookText },
    { name: "stores", start: { page: "stores" }, after: scrollToEdeka },
    { name: "shopping-plan", start: { page: "shopPlan" }, after: rejectFirstProduct },
    { name: "shopping-plan-off-route", start: { page: "shopPlan" }, after: shootOffRoute },
    { name: "whats-new", start: { whatsNew: true } },
    { name: "setup", start: { setup: true }, after: shootSetupSteps },
    { name: "import-dialog", start: { importRecipe: true } }, // job list in the dialog
    { name: "plugin-settings-page", start: { page: "settings" }, after: openVideoHelp },
  ];
}

/** The recipe editor: open the recipe, then "Edit" from its toolbar or, on a phone, from the menu. */
export async function shootEditor({ page, shot, view }, openPage, recipe) {
  await openPage({ recipe });
  const direct = page
    .locator(`${view} button:is([aria-label="Edit"], [title="Edit"], [aria-label="Bearbeiten"], [title="Bearbeiten"])`)
    .first();
  if (await direct.isVisible().catch(() => false)) await direct.click();
  else {
    await page
      .locator(`${view} button:is([aria-label="More actions"], [aria-label="Weitere Aktionen"])`)
      .first()
      .click();
    await page
      .locator(`${view} [role="menuitem"]`)
      .filter({ hasText: /^(Edit|Bearbeiten)/ })
      .first()
      .click();
  }
  await page.waitForTimeout(800);
  await shot("editor");
  // The lower sections of the editor (steps, notes).
  const scroll = (to) =>
    page.evaluate((top) => {
      for (const el of document.querySelectorAll(".rz-root *"))
        if (el.scrollHeight > el.clientHeight + 50) el.scrollTop = top ? el.scrollHeight : 0;
    }, to);
  await scroll(true);
  await page.waitForTimeout(300);
  await shot("editor-bottom");
  await scroll(false);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
}
