// The screens `pnpm e2e` photographs. To cover a screen you changed, add an entry to `pagesFor()`: a name, the argument
// of the plugin's open() and, if the screen needs a click or a scroll first, an `after` hook that takes more shots.
// `ctx` is { page, shot, view } (see shoot.mjs); `shot(name)` saves a screenshot of the window.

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

/** The EDEKA and REWE blocks lie below the fold: scroll to each and look at its sentence about the terms. Nothing is tapped: the search would ask edeka.de or rewe.de. */
async function scrollToEdeka({ page, shot, view }) {
  await page.locator(`${view} #rz-edeka`).scrollIntoViewIfNeeded({ timeout: 5000 });
  await page.waitForTimeout(300);
  await shot("stores-edeka");
  // The block goes to the top of the view, not just into it: on a phone the navigation bar would otherwise cover the note under the block.
  await page.locator(`${view} #rz-rewe`).evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(300);
  await shot("stores-rewe");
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
  await page.locator(`${view} [data-row="video"]`).click();
  await page.waitForTimeout(400);
  await shot("video-help");
  // The page is long: the lower sections too.
  await page.locator(`${view} .rz-video-hilfe section`).last().scrollIntoViewIfNeeded({ timeout: 5000 });
  await page.waitForTimeout(300);
  await shot("video-help-bottom");
}

/** The variants above the plan (ADR 0016), when the example list has more than one: a shot, a tap on the first one, a shot (the number is kept in this vault's local storage only). */
async function shootVariants({ page, shot, view }) {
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

/** The mix of two pack sizes ("1 x 500 g + 1 x 250 g") of the example list: its parts with their prices, in the real Obsidian. */
async function shootMix({ page, shot, view }) {
  await shootVariants({ page, shot, view });
  const parts = page.locator(`${view} .rz-sp-teile`).first();
  await parts.waitFor({ timeout: 5000 });
  await parts.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shot("shopping-plan-mix");
  await page.locator(`${view} .rz-sp-wahlzeile button`).first().scrollIntoViewIfNeeded();
}

/** A tap on "Not this product": the product is written as rejected and a bar offers to take it back (the throwaway vault only). */
async function rejectFirstProduct({ page, shot, view }) {
  await shootMix({ page, shot, view });
  await page.locator(`${view} .rz-sp-wahlzeile button`).first().click();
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

export function pagesFor(lang) {
  const r = recipesFor(lang);
  return [
    { name: "overview", start: { page: "overview" } }, // with the "Imports" section (two jobs written by setupVault)
    { name: "recipe", start: { recipe: r.plain } },
    { name: "recipe-groups", start: { recipe: r.groups }, after: scrollToIngredients },
    { name: "shopping", start: { page: "shopping" }, after: shootRecipeNameStates },
    { name: "plan", start: { page: "plan" } },
    { name: "what-to-cook", start: { page: "cook" } },
    { name: "stores", start: { page: "stores" }, after: scrollToEdeka },
    { name: "shopping-plan", start: { page: "shopPlan" }, after: rejectFirstProduct },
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
