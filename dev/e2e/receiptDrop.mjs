// A receipt file dragged from the operating system onto the receipts page, in the real Obsidian (issues #495, #503). The vitest tests fire synthetic events at the
// page; this check sends a real drag through the Chrome DevTools Protocol (`Input.dispatchDragEvent`: dragEnter, dragOver, drop, with a file path in the drag data),
// the way a file from the Explorer or Finder arrives, through Obsidian's own listeners first. On the import step the zone must light up while the file is over
// the page; on the purchase history the overlay must show; in both the file must reach the review, and Obsidian must not have taken the file into the vault.
// The PDF is invented and lies in the throwaway run folder.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { receiptPdf } from "./receiptPdf.mjs";

const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';

/** The centre of an element in the page's CSS pixels. */
async function centre(page, selector) {
  const box = await page.locator(`${VIEW} ${selector}`).first().boundingBox();
  if (!box) throw new Error(`drop check: ${selector} is not on the page`);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + Math.min(box.height / 2, 200)) };
}

/** What the page shows of the drag at this moment: the lit zone, the overlay. */
const looks = (page) =>
  page.evaluate((view) => {
    const root = document.querySelector(view);
    return {
      zone: !!root?.querySelector(".rz-bon-zone"),
      lit: !!root?.querySelector(".rz-bon-zone-an"),
      overlay: !!root?.querySelector(".rz-bon-ablage"),
    };
  }, VIEW);

/** Enter and move over the page with a file from the system, look, and drop it; resolves to what was seen while it was over. */
async function dragOntoPage(cdp, page, where, file, name, shot) {
  const data = { items: [], files: [file], dragOperationsMask: 1 };
  await cdp.send("Input.dispatchDragEvent", { type: "dragEnter", ...where, data });
  await cdp.send("Input.dispatchDragEvent", { type: "dragOver", ...where, data });
  await page.waitForTimeout(300);
  const seen = await looks(page);
  await shot?.(page, name);
  await cdp.send("Input.dispatchDragEvent", { type: "drop", ...where, data });
  return seen;
}

async function expectReview(page, what) {
  await page.locator(`${VIEW} .rz-bon-zeile`).first().waitFor({ timeout: 15000 });
  const rows = await page.locator(`${VIEW} .rz-bon-zeile`).count();
  if (rows < 2) throw new Error(`drop check (${what}): the review shows ${rows} lines, expected 2`);
  console.log(`drop of a file from the system, ${what}: review with ${rows} lines`);
}

/** The files in the vault root: Obsidian must not copy a dropped file in. */
const rootFiles = (page) =>
  page.evaluate(() =>
    app.vault
      .getRoot()
      .children.map((c) => c.path)
      .sort(),
  );

export async function checkReceiptDrop({ page, runDir, shot }) {
  const dir = path.join(runDir, "drop-check");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "invented-drop.pdf");
  writeFileSync(file, receiptPdf());
  const cdp = await page.context().newCDPSession(page);
  const problems = [];
  const before = await rootFiles(page);
  try {
    // 1. The import step: the zone is there before any drag, lights up during it, and the file reaches the review.
    await page.evaluate(() => app.plugins.plugins["better-cooking"].open({ page: "receipts" }));
    await page.locator(`${VIEW} .rz-bon-import`).waitFor({ timeout: 15000 });
    const idle = await looks(page);
    const over = await dragOntoPage(
      cdp,
      page,
      await centre(page, ".rz-bon-import"),
      file,
      "receipts-drop-import",
      shot,
    );
    console.log(`drop onto the import step: idle ${JSON.stringify(idle)}, while over ${JSON.stringify(over)}`);
    if (!idle.zone) problems.push("the import step shows no drop zone");
    if (!over.lit) problems.push("the zone did not light up during a real drag over the import step");
    await expectReview(page, "import step").catch((e) => problems.push(e.message));

    // 2. The purchase history: the overlay shows, and the file opens the import and its review.
    await page.evaluate(() => app.plugins.plugins["better-cooking"].open({ page: "receiptHistory" }));
    await page.locator(`${VIEW} .rz-bon-ziel`).waitFor({ timeout: 15000 });
    const spot = await centre(page, ".rz-bon-ziel");
    const hist = await dragOntoPage(cdp, page, spot, file, "receipts-drop-history", shot);
    console.log(`drop onto the purchase history: while over ${JSON.stringify(hist)}`);
    if (!hist.overlay) problems.push("no sign during a real drag over the purchase history");
    await expectReview(page, "purchase history").catch((e) => problems.push(e.message));

    const after = await rootFiles(page);
    if (after.join("|") !== before.join("|"))
      problems.push(`Obsidian took the file into the vault: ${after.filter((f) => !before.includes(f))}`);
  } finally {
    await cdp.detach().catch(() => {});
    await page.evaluate(() => app.workspace.getLeavesOfType("rezepte-view").forEach((l) => l.detach()));
  }
  if (problems.length) throw new Error(problems.join("; "));
}
