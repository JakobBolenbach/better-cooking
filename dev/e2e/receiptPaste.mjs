// A picture pasted onto the import step of the receipts, in the real Obsidian (issue #504). The picture is put on the system clipboard with Electron's own
// `clipboard.writeImage` and pasted with a real Ctrl+V; where the key press raises no paste event in the headless run, the same paste is sent as a synthetic
// event with the picture (the run says which one it was). What proves the paste: the page's own message about a picture (no AI is set up in this vault, and
// the intro of the page does not say it), which only a read of the picture gives. The negative case: the same paste into a note that is open in another pane
// must not be taken (the page is not the tab in front) and must not be stopped.
const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';
const TAKEN = /This is a picture|Das ist ein Bild/;
const importText = (page) =>
  page.evaluate((sel) => document.querySelector(sel)?.textContent ?? "", `${VIEW} .rz-bon-import`);

/** A small PNG on the system clipboard; false where Electron's clipboard is not reachable from the page. */
const putPicture = (page) =>
  page.evaluate(() => {
    try {
      const { clipboard, nativeImage } = window.require("electron");
      const c = document.createElement("canvas");
      c.width = c.height = 8;
      c.getContext("2d").fillRect(0, 0, 8, 8);
      clipboard.writeImage(nativeImage.createFromDataURL(c.toDataURL("image/png")));
      return true;
    } catch {
      return false;
    }
  });

/** The paste as an event, for where the key press does not raise one: a File on the clipboard data, sent at `sel`. */
const syntheticPaste = (page, sel) =>
  page.evaluate(async (sel) => {
    const c = document.createElement("canvas");
    c.width = c.height = 8;
    const png = await new Promise((r) => c.toBlob(r, "image/png"));
    const data = new DataTransfer();
    data.items.add(new File([png], "image.png", { type: "image/png" }));
    document
      .querySelector(sel)
      .dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, sel);

export async function checkReceiptPaste({ page, problems, freshImport }) {
  const real = await putPicture(page);
  console.log(`paste: the picture is on the system clipboard: ${real}`);
  // 1. Onto the import step, as the tab in front, with nothing focused.
  await freshImport(page);
  const before = await importText(page);
  if (TAKEN.test(before)) problems.push("the import step already says it read a picture before the paste");
  await page.locator(`${VIEW} .rz-bon-import .rz-ue-info`).click();
  let via = "Ctrl+V";
  if (real) await page.keyboard.press("Control+V");
  const taken = () =>
    page.waitForFunction(
      (sel) => /This is a picture|Das ist ein Bild/.test(document.querySelector(sel)?.textContent ?? ""),
      `${VIEW} .rz-bon-import`,
      {
        timeout: real ? 4000 : 100,
      },
    );
  let ok = await taken().then(
    () => true,
    () => false,
  );
  if (!ok) {
    via = "a synthetic paste event";
    await syntheticPaste(page, `${VIEW} .rz-bon-import`);
    ok = await taken().then(
      () => true,
      () => false,
    );
  }
  console.log(`paste onto the import step: taken ${ok}, by ${via}`);
  if (!ok) problems.push("a pasted picture was not taken like a picked one");
  // The card of the chosen file shows it, in place of the drop zone; Remove gives the zone back (#537).
  const card = page.locator(`${VIEW} .rz-bon-gewaehlt`);
  const zone = page.locator(`${VIEW} .rz-bon-zone`);
  console.log(`chosen-file card after the paste: ${await card.count()}, drop zone: ${await zone.count()}`);
  if ((await card.count()) !== 1) problems.push("no card of the chosen file after a paste");
  if ((await zone.count()) !== 0) problems.push("the drop zone stays while a file is chosen");
  if (/Pasted picture|Eingefügtes Bild/.test((await card.textContent()) ?? "") === false)
    problems.push("the card does not say it is a pasted picture");
  await card.locator("button").click();
  if ((await zone.count()) !== 1 || (await card.count()) !== 0) problems.push("Remove did not give the drop zone back");

  // 1b. Focus on the leaf around the page (what Obsidian leaves after a click on the page), not inside it (#537).
  await freshImport(page);
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    el.tabIndex = -1;
    el.focus();
  }, VIEW);
  const focusOnLeaf = await page.evaluate((sel) => document.activeElement === document.querySelector(sel), VIEW);
  // Where the real key's paste event lands (the log says it, so that a miss can be told from a listener that ignored it).
  await page.evaluate(() => {
    window.__pasteSeen = [];
    document.addEventListener(
      "paste",
      (e) => window.__pasteSeen.push(`${e.target?.nodeName}.${String(e.target?.className).slice(0, 60)}`),
      { capture: true },
    );
  });
  await page.waitForTimeout(300);
  if (real) await page.keyboard.press("Control+V");
  let aroundOk = real
    ? await taken().then(
        () => true,
        () => false,
      )
    : false;
  const byKey = aroundOk;
  console.log(`paste events seen after the key: ${JSON.stringify(await page.evaluate(() => window.__pasteSeen))}`);
  if (!aroundOk) {
    await syntheticPaste(page, VIEW);
    aroundOk = await taken().then(
      () => true,
      () => false,
    );
  }
  console.log(
    `paste with the focus on the leaf (focused: ${focusOnLeaf}): taken ${aroundOk}, by ${byKey ? "Ctrl+V" : "a synthetic paste event"}`,
  );
  if (!focusOnLeaf) problems.push("the focus could not be put on the leaf around the page, the check proves nothing");
  // A synthetic event is no proof of what Obsidian's focus does with the real key: where the clipboard was real, the key must have worked.
  if (real && !byKey) problems.push("Ctrl+V with the focus on the leaf was not taken (only the synthetic event was)");
  if (!aroundOk) problems.push("a paste with the focus on the leaf around the page was not taken");

  // 2. Into a note in another pane: not taken, and the page is not the tab in front.
  await freshImport(page);
  const name = "paste-check.md";
  const files = () =>
    page.evaluate(() =>
      app.vault
        .getFiles()
        .map((f) => f.path)
        .sort(),
    );
  const filesBefore = await files();
  await page.evaluate(async (name) => {
    const file = await app.vault.create(name, "");
    const leaf = app.workspace.getLeaf("split");
    await leaf.openFile(file);
    app.workspace.setActiveLeaf(leaf, { focus: true });
  }, name);
  const editor = page.locator(".workspace-leaf.mod-active .cm-content").first();
  await editor.waitFor({ timeout: 10000 });
  await editor.click();
  if (real) await page.keyboard.press("Control+V");
  else await syntheticPaste(page, ".workspace-leaf.mod-active .cm-content");
  await page.waitForTimeout(1000);
  if (TAKEN.test(await importText(page)))
    problems.push("a picture pasted into a note in another pane was taken by the import page");
  // Whatever Obsidian made of the paste (an attachment) and the note go again.
  await page.evaluate(async (name) => {
    app.workspace.getLeavesOfType("markdown").forEach((l) => l.detach());
    const f = app.vault.getFileByPath(name);
    if (f) await app.vault.delete(f, true);
  }, name);
  await page.waitForTimeout(500);
  const made = (await files()).filter((f) => !filesBefore.includes(f));
  for (const path of made)
    await page.evaluate(async (p) => {
      const f = app.vault.getFileByPath(p);
      if (f) await app.vault.delete(f, true);
    }, path);
  console.log(
    `paste into a note in another pane: not taken${made.length ? ` (Obsidian made ${made.join(", ")}, removed)` : ""}`,
  );
}
