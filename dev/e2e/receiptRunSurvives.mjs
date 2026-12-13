// A run of receipts belongs to the open view, not to the page (issue #601), in the real Obsidian: "Read all 3 with my AI" is started, the page is left for the
// settings and the purchase history (both say that a run goes on), a request is seen to start while the page is gone, and the page is opened again: the progress,
// the answers read meanwhile and the review at the first receipt are still there, and "Stop" works. The AI is a stand-in on the service (no request leaves, no
// key is needed): each answer takes a moment and every call is counted. The three pictures are invented names with a few bytes; nothing is saved.
const READ = { ok: false, message: "A picture.", quiet: true };
const AI_PROGRESS = "(The AI is reading receipt|Die KI liest Bon)";
const OF = "(of|von)";
const HINT =
  `^(${AI_PROGRESS} [123] ${OF} 3|Receipts waiting for your review: [123]|Bons warten auf deine Prüfung: [123]|` +
  "Receipt [123] of 3 is waiting for your review|Bon [123] von 3 wartet auf deine Prüfung)$";

export async function checkReceiptRunSurvives({ page, shot, view }) {
  await page
    .locator(`${view} .rz-bon-wahl .rz-knopf`)
    .filter({ hasText: /^(Add another|Weiteren hinzufügen)$/ })
    .click();
  // The stand-in: a picture is offered to the AI route, and each request answers after a moment with the invented bon below; every call is counted.
  await page.evaluate((read) => {
    const svc = app.plugins.plugins["better-cooking"].receipts;
    svc.__saved = { visionInfo: svc.visionInfo, readFile: svc.readFile, readWithAi: svc.readWithAi };
    svc.__calls = 0;
    svc.visionInfo = () => ({ state: "ready", provider: "Test AI", model: "test-1", unsure: false });
    svc.readFile = async (name) => ({
      ...read,
      aiSource: { name, data: new ArrayBuffer(4), kind: "image", fileKind: "png" },
    });
    svc.readWithAi = async () => {
      svc.__calls++;
      await new Promise((r) => setTimeout(r, 2500));
      const text = [
        "REWE Markt GmbH",
        "HAFERDRINK 1,29 B",
        "SUMME EUR 1,29",
        "Geg. BAR EUR 1,29",
        "Datum: 06.12.2026",
      ].join("\n");
      const out = await svc.readText(text);
      return out.ok ? { ok: true, draft: { ...out.draft, source: "ai-photo" } } : out;
    };
  }, READ);
  const calls = () => page.evaluate(() => app.plugins.plugins["better-cooking"].receipts.__calls);
  try {
    const png = Buffer.from("89504e470d0a1a0a", "hex");
    await page
      .locator(`${view} input[type=file]`)
      .setInputFiles([1, 2, 3].map((n) => ({ name: `drei-${n}.png`, mimeType: "image/png", buffer: png })));
    await page
      .locator(`${view} .rz-bon-import .rz-knopf`)
      .filter({ hasText: /^(Read all 3 with my AI|Alle 3 mit meiner KI lesen)$/ })
      .click();
    const head = `${view} .rz-bon-folge strong`;
    // The first text of the element `sel` (or of any element it matches) must match `re` as a whole.
    const wait = (re, sel = head) =>
      page.waitForFunction(
        ([s, source]) =>
          [...document.querySelectorAll(s)].some((e) => new RegExp(source).test(e.textContent?.trim() ?? "")),
        [sel, re],
        { timeout: 20000 },
      );
    await wait(`^${AI_PROGRESS} 1 ${OF} 3$`);
    // Leave for the settings: the page is gone, the requests go on.
    await page.evaluate(() => app.plugins.plugins["better-cooking"].open({ page: "settings" }));
    await page.locator(`${view} [data-row="shopping"]`).click();
    const hint = `${view} .rz-bon-wahl p[role=status]`;
    await wait(HINT, hint);
    await page.locator(hint).scrollIntoViewIfNeeded();
    await shot("receipts-run-hint");
    // The purchase history, which leads to the page too, says it as well.
    await page.evaluate(() => app.plugins.plugins["better-cooking"].open({ page: "receiptHistory" }));
    await wait(HINT, `${view} .rz-bon-ziel [role=status]`);
    await shot("receipts-run-hint-history");
    // A request starts while the page is gone: the count goes up although nobody is on the page.
    const before = await calls();
    await page.waitForFunction((n) => app.plugins.plugins["better-cooking"].receipts.__calls > n, before, {
      timeout: 20000,
    });
    await page.evaluate(() => app.plugins.plugins["better-cooking"].open({ page: "settings" }));
    await page.locator(`${view} [data-row="shopping"]`).click();
    await page
      .locator(`${view} .rz-bon-wahl .rz-knopf`)
      .filter({ hasText: /^(Import a receipt|Kassenbon importieren)$/ })
      .click();
    // The run is where it was: either still reading, or at the first receipt, which was read meanwhile.
    await wait(`^(${AI_PROGRESS} [23] ${OF} 3|(Receipt|Bon) 1 ${OF} 3)$`);
    await shot("receipts-run-back");
    const stop = page.locator(`${view} .rz-bon-anhalten`);
    if (await stop.isVisible().catch(() => false)) {
      await stop.click();
      await page.locator(`${view} .rz-bon-zeile`).first().waitFor({ timeout: 20000 });
    }
    await wait(`^(Receipt|Bon) 1 ${OF} 3$`);
    // End the run (Back asks about the answers of the AI that are not saved): the summary shows, nothing was saved.
    await page.locator(`${view} .rz-ue-kopf button`).first().click();
    await page.locator(`${view} [role=alertdialog] .rz-knopf`).first().click();
    await page.locator(`${view} .rz-bon-folge-ende`).waitFor({ timeout: 10000 });
    console.log(`receipt run survives leaving the page: ok (${await calls()} request(s) of the stand-in)`);
  } finally {
    await page.evaluate(() => {
      const svc = app.plugins.plugins["better-cooking"].receipts;
      Object.assign(svc, svc.__saved);
      delete svc.__saved;
      delete svc.__calls;
    });
  }
}
