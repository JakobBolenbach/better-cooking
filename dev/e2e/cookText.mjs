// "What can I cook?" (#624): the page shows no chips, no "Understood" row and no "Removed" line; the text stays as typed
// and the recipes that fit still come from it. Runs on the shot of the page "what-to-cook". (The e2e vault has no AI.)

/** Waits until exactly `n` elements match `sel`; a clear message if never. */
async function countIs(page, sel, n, what) {
  await page
    .waitForFunction(([s, c]) => document.querySelectorAll(s).length === c, [sel, n], { timeout: 5000 })
    .catch(async () => {
      throw new Error(`cook page ${what}: ${await page.locator(sel).count()} of "${sel}", wanted ${n}`);
    });
}

export async function checkCookText({ page, shot, view }) {
  const field = page.locator(`${view} .rz-da-feld textarea`);
  const text = "Ich habe noch Paprika und Tomaten im Kühlschrank außerdem noch Eier";
  await field.fill(text);
  // Nothing of the plugin's reading is drawn: no chips, no crosses, no "Understood" row, no "Removed" line.
  await page.locator(`${view} .rz-da-karte, ${view} .rz-da-zahl`).first().waitFor({ timeout: 5000 });
  for (const sel of [".rz-da-chip", ".rz-da-chips", ".rz-da-verstanden", ".rz-da-entfernt", ".rz-da-feld button"]) {
    await countIs(page, `${view} ${sel}`, 0, `has no ${sel}`);
  }
  const shown = await page.locator(view).innerText();
  if (/Verstanden|Understood|Entfernt|Removed/.test(shown)) throw new Error("cook page still names the chip row");
  if ((await field.inputValue()) !== text) throw new Error("cook page changed the text of the field");
  await shot("what-to-cook-typed");
  await field.fill("");
}
