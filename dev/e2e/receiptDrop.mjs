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
const vaultFiles = (page) =>
  page.evaluate(() =>
    app.vault
      .getRoot()
      .children.map((c) => c.path)
      .sort(),
  );

/** The import step anew: through the history, so that an open review is gone. */
async function freshImport(page) {
  await page.evaluate(async () => {
    await app.plugins.plugins["better-cooking"].open({ page: "receiptHistory" });
  });
  await page.locator(`${VIEW} .rz-bon-ziel`).waitFor({ timeout: 15000 });
  await page.evaluate(() => app.plugins.plugins["better-cooking"].open({ page: "receipts" }));
  await page.locator(`${VIEW} .rz-bon-import`).waitFor({ timeout: 15000 });
}

export async function checkReceiptDrop({ page, runDir, shot }) {
  const dir = path.join(runDir, "drop-check");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "invented-drop.pdf");
  writeFileSync(file, receiptPdf());
  const cdp = await page.context().newCDPSession(page);
  const problems = [];
  // A vault file for the drag from Obsidian's own file explorer (made before the snapshot of the vault).
  const inVault = "invented-explorer-drop.pdf";
  await page.evaluate(
    async ([name, text]) => {
      if (!app.vault.getFileByPath(name)) await app.vault.createBinary(name, new TextEncoder().encode(text).buffer);
    },
    [inVault, receiptPdf()],
  );
  const before = await vaultFiles(page);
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
    // After the drop the zone is dark again (back on the import step by Cancel), and it stays lit while the drag moves over a child (the paste row).
    await freshImport(page);
    const data = { items: [], files: [file], dragOperationsMask: 1 };
    const send = (type, where) => cdp.send("Input.dispatchDragEvent", { type, ...where, data });
    await send("dragEnter", await centre(page, ".rz-bon-import"));
    await send("dragOver", await centre(page, ".rz-bon-import"));
    await send("dragOver", await centre(page, ".rz-bon-text button"));
    await page.waitForTimeout(200);
    const onChild = await looks(page);
    if (!onChild.lit) problems.push("the zone went dark while the drag moved onto the paste row");
    // Escape or a drag away: the zone must not stay lit (the page gets no leave; the dragover stopping is the sign, 0.8 s).
    await cdp.send("Input.cancelDragging");
    await page.waitForTimeout(1200);
    const cancelled = await looks(page);
    console.log(`drag cancelled: ${JSON.stringify(cancelled)}`);
    if (cancelled.lit) problems.push("the zone stayed lit after the drag was cancelled");
    // A picture pasted onto the import step (#504): a synthetic paste event with a File (a real clipboard cannot be filled headless) must be taken like a picked
    // picture: no AI is set up in this vault, so the page says that only the own AI reads a picture, and no request is made (none is possible here).
    await page.evaluate(async (sel) => {
      const c = document.createElement("canvas");
      c.width = c.height = 8;
      const png = await new Promise((r) => c.toBlob(r, "image/png"));
      const data = new DataTransfer();
      data.items.add(new File([png], "image.png", { type: "image/png" }));
      document
        .querySelector(sel)
        .dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, `${VIEW} .rz-bon-import`);
    await page
      .waitForFunction(
        (sel) => /own AI|eigene KI/.test(document.querySelector(sel)?.textContent ?? ""),
        `${VIEW} .rz-bon-import`,
        { timeout: 10000 },
      )
      .catch(() => problems.push("a pasted picture was not taken like a picked one"));
    // A drag from Obsidian's file explorer (a vault file) onto the page: it reaches the review and Obsidian's drag manager is clear afterwards.
    await page.evaluate(() => app.workspace.leftSplit.expand());
    await page.evaluate((name) => {
      const leaf = app.workspace.getLeavesOfType("file-explorer")[0];
      if (leaf) void app.workspace.revealLeaf(leaf);
      return name;
    }, inVault);
    const row = `.nav-file-title[data-path="${inVault}"]`;
    await page.locator(row).first().waitFor({ timeout: 10000 });
    await page.dragAndDrop(row, `${VIEW} .rz-bon-import`);
    await expectReview(page, "vault file from the explorer").catch((e) => problems.push(e.message));
    const draggable = await page.evaluate(() => app.dragManager?.draggable ?? null);
    if (draggable !== null) problems.push("Obsidian's drag manager still holds a drag after the explorer drop");

    // 2. The purchase history: the overlay shows, and the file opens the import and its review.
    await page.evaluate(() => app.plugins.plugins["better-cooking"].open({ page: "receiptHistory" }));
    await page.locator(`${VIEW} .rz-bon-ziel`).waitFor({ timeout: 15000 });
    const spot = await centre(page, ".rz-bon-ziel");
    const hist = await dragOntoPage(cdp, page, spot, file, "receipts-drop-history", shot);
    console.log(`drop onto the purchase history: while over ${JSON.stringify(hist)}`);
    if (!hist.overlay) problems.push("no sign during a real drag over the purchase history");
    await expectReview(page, "purchase history").catch((e) => problems.push(e.message));

    const after = await vaultFiles(page);
    if (after.join("|") !== before.join("|"))
      problems.push(`Obsidian took the file into the vault: ${after.filter((f) => !before.includes(f))}`);
  } finally {
    await cdp.detach().catch(() => {});
    await page.evaluate(async (name) => {
      const f = app.vault.getFileByPath(name);
      if (f) await app.fileManager.trashFile(f);
    }, inVault);
    await page.evaluate(() => app.workspace.getLeavesOfType("rezepte-view").forEach((l) => l.detach()));
  }
  if (problems.length) throw new Error(problems.join("; "));
}
