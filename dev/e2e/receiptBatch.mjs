// Several receipts at once in the real Obsidian (issue #551): two invented PDFs of the same bon are given to the device input of the import step (as the file chooser does).
// The run must read them one after the other ("Receipt 1 of 2"), save the first, show the duplicate warning at the second (the note of the first is found at once), skip it
// and end with the summary. The notes this check saved are trashed again at the end.
import { receiptPdf } from "./receiptPdf.mjs";

const LINES = [
  "REWE Markt GmbH",
  "Beispielweg 1",
  "EUR",
  "HAFERDRINK                    1,29 B",
  "BROT HELL                     2,10 B",
  "SUMME            EUR          3,39",
  "Geg. BAR         EUR          3,39",
  "Datum:   06.12.2026",
  "Uhrzeit: 10:11:12 Uhr",
];

const marked = (page) =>
  page.evaluate(() =>
    app.vault
      .getMarkdownFiles()
      .map((f) => f.path)
      .filter((p) => /(Receipts|Kassenbons)\//.test(p)),
  );

export async function checkReceiptBatch({ page, shot, view }) {
  const before = new Set(await marked(page));
  await page
    .locator(`${view} .rz-bon-wahl .rz-knopf`)
    .filter({ hasText: /^(Add another|Weiteren hinzufügen)$/ })
    .click();
  const buffer = Buffer.from(receiptPdf(LINES));
  await page
    .locator(`${view} input[type=file]`)
    .setInputFiles([1, 2].map((n) => ({ name: `zwei-${n}.pdf`, mimeType: "application/pdf", buffer })));
  const head = page.locator(`${view} .rz-bon-folge`);
  const wait = async (re) => {
    await page.waitForFunction(
      ([sel, source]) => new RegExp(source).test(document.querySelector(sel)?.textContent ?? ""),
      [`${view} .rz-bon-folge`, re],
      { timeout: 10000 },
    );
  };
  await wait("(Receipt|Bon) 1 (of|von) 2");
  await page.locator(`${view} .rz-bon-zeile`).first().waitFor({ timeout: 10000 });
  await shot("receipts-batch-first");
  const button = (re) => page.locator(`${view} .rz-bon-fuss .rz-knopf`).filter({ hasText: re });
  await button(/^(Save|Speichern)$/).click();
  await wait("(Receipt|Bon) 2 (of|von) 2");
  await page.locator(`${view} .rz-bon-band.rz-hinweis-warn`).waitFor({ timeout: 10000 });
  await shot("receipts-batch-duplicate");
  await button(/^(Skip|Überspringen)$/).click();
  await page.locator(`${view} .rz-bon-folge-ende`).waitFor({ timeout: 10000 });
  const summary = await page.locator(`${view} .rz-bon-folge-ende [role=status]`).textContent();
  if (!/(Saved|Gespeichert): 1/.test(summary ?? "") || !/(Skipped|Übersprungen): 1/.test(summary ?? ""))
    throw new Error(`the summary of the run says "${summary}"`);
  await shot("receipts-batch-summary");
  if ((await head.count()) !== 0) throw new Error("the progress line is still there on the summary");
  const added = (await marked(page)).filter((p) => !before.has(p));
  await page.evaluate(async (paths) => {
    app.vault.setConfig("trashOption", "local");
    for (const p of paths) {
      const f = app.vault.getFileByPath(p);
      if (f) await app.fileManager.trashFile(f);
    }
  }, added);
  console.log(`receipt run of two: ${summary}, ${added.length} note(s) saved and trashed again`);
}
