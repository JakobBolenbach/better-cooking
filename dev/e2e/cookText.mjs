// "What can I cook?" (#600): a chip taken away with its cross also leaves the text where an entry of its own reads as the
// name (a typed plural and a singular are the same ingredient), the line structure stays, and typing the name again gives
// the chip again, also inside a sentence (#609). Runs on the shot of the page "what-to-cook". (The e2e vault has no AI, so only the plugin's own chips.)

/** Waits until the text of the field is `want`; a clear message if it never is. */
async function fieldIs(page, view, want, what) {
  const sel = `${view} .rz-da-feld textarea`;
  await page
    .waitForFunction(([s, w]) => document.querySelector(s)?.value === w, [sel, want], { timeout: 5000 })
    .catch(async () => {
      throw new Error(`cook text ${what}: "${await page.locator(sel).inputValue()}", wanted "${want}"`);
    });
}

/** Waits until exactly `n` chips are shown. */
async function chipsAre(page, view, n, what) {
  const sel = `${view} .rz-da-chip`;
  await page
    .waitForFunction(([s, c]) => document.querySelectorAll(s).length === c, [sel, n], { timeout: 5000 })
    .catch(async () => {
      throw new Error(`cook chips ${what}: ${await page.locator(sel).count()}, wanted ${n}`);
    });
}

export async function checkCookChipText({ page, shot, view }) {
  const field = page.locator(`${view} .rz-da-feld textarea`);
  const chip = (name) => page.locator(`${view} .rz-da-chip`).filter({ hasText: name });
  await field.fill("Paprika, Tomaten, Eier");
  await chipsAre(page, view, 3, "after typing");
  await chip("Tomaten").locator("button").click();
  await fieldIs(page, view, "Paprika, Eier", "after the cross");
  await chipsAre(page, view, 2, "after the cross");
  await shot("what-to-cook-chip-removed");
  await field.fill("Paprika, Eier, Tomaten");
  await chipsAre(page, view, 3, "after typing the name again");
  // The line structure stays, and a singular and a plural entry are one ingredient.
  await field.fill("Paprika\nTomaten, Eier, Tomate");
  await chipsAre(page, view, 4, "of two lines");
  await chip("Tomaten").locator("button").click();
  await fieldIs(page, view, "Paprika\nEier", "after the cross in the middle of a line");
  // A name typed again inside a sentence comes back (#609); the names taken away are listed with a button each.
  const removed = page.locator(`${view} .rz-da-entfernt`);
  await field.fill("Pilze, Tomaten");
  await chip("Pilze").locator("button").click();
  await fieldIs(page, view, "Tomaten", "after the cross on Pilze");
  await removed.waitFor({ timeout: 5000 });
  await shot("what-to-cook-removed-line");
  await field.fill("Tomaten und Pilze");
  await removed.waitFor({ state: "detached", timeout: 5000 });
  await chipsAre(page, view, 2, "after typing the name in a sentence");
  await chip("Pilze").locator("button").click();
  await removed.waitFor({ timeout: 5000 });
  await removed.locator("button").click();
  await removed.waitFor({ state: "detached", timeout: 5000 });
  await chipsAre(page, view, 2, "after the button brought the name back");
  await field.fill("");
}
