// "What can I cook?" (#600): a chip taken away with its cross also leaves the text when it stands there as an entry of
// its own, and typing the name again gives the chip again. Runs on the shot of the page "what-to-cook".
const NAMES = ["paprika", "tomaten", "eier"];

/** The chips by their text. */
const chipTexts = (page, view) =>
  page.locator(`${view} .rz-da-chip > span:first-child`).evaluateAll((els) => els.map((e) => e.textContent));

export async function checkCookChipText({ page, shot, view }) {
  const field = page.locator(`${view} .rz-da-feld textarea`);
  await field.fill("Paprika, Tomaten, Eier");
  await page.locator(`${view} .rz-da-chip`).nth(2).waitFor({ timeout: 5000 });
  const before = await chipTexts(page, view);
  if (before.map((c) => c.toLowerCase()).join() !== NAMES.join()) throw new Error(`cook chips: ${before.join(", ")}`);
  await page.locator(`${view} .rz-da-chip`).filter({ hasText: "Tomaten" }).locator("button").click();
  await page.waitForTimeout(300);
  const text = await field.inputValue();
  if (text !== "Paprika, Eier") throw new Error(`cook text after the cross: "${text}"`);
  const after = await chipTexts(page, view);
  if (after.length !== 2) throw new Error(`cook chips after the cross: ${after.join(", ")}`);
  await shot("what-to-cook-chip-removed");
  await field.fill("Paprika, Eier, Tomaten");
  await page.waitForTimeout(300);
  if ((await chipTexts(page, view)).length !== 3) throw new Error("cook: the typed name gave no chip again");
  await field.fill("");
}
