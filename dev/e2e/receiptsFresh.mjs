// The page "Receipts" at its import step, whatever an earlier check left open (issue #601: the page keeps its state while the view is open, so a review or a
// summary of an earlier check is still there when the page is opened again): Back until the import step shows, and a chosen file removed.
const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';

export async function openFreshReceipts(page) {
  await page.evaluate(() => app.plugins.plugins["better-cooking"].open({ page: "receipts" }));
  for (let i = 0; i < 4; i++) {
    const found = await page
      .locator(`${VIEW} .rz-bon-import`)
      .first()
      .waitFor({ state: "visible", timeout: 2500 })
      .then(
        () => true,
        () => false,
      );
    if (found) {
      // A file chosen earlier (with its message) is still chosen: Remove gives the drop zone back.
      const card = page.locator(`${VIEW} .rz-bon-gewaehlt`);
      if ((await card.count()) > 0) await card.locator("button").click();
      // The page settles (the focus moves after a Remove) before the check goes on.
      await page.waitForTimeout(500);
      return;
    }
    // Only the receipts page is left with Back (its title is the page's or the review's); on another page something is wrong, not stale.
    const title = (await page.locator(`${VIEW} .rz-ue-titelzeile h1`).first().textContent()) ?? "";
    if (!/^(Receipts|Kassenbons|Check the receipt|Kassenbon prüfen)$/.test(title.trim()))
      throw new Error(`the receipts page is not open, the page says "${title}"`);
    await page.locator(`${VIEW} .rz-ue-kopf button`).first().click();
  }
  await page.locator(`${VIEW} .rz-bon-import`).waitFor({ timeout: 15000 });
}
