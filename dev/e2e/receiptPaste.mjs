// A picture pasted onto the import step of the receipts, in the real Obsidian (issues #504, #548). The picture is put on the system clipboard with the web
// Clipboard API (Electron 45 of Obsidian 1.16 no longer gives the page Electron's `clipboard`) and pasted with a real Ctrl+V, after a click on plain text of the page, after a click on the drop zone and a dismissed file chooser, and
// with the focus on the leaf around the page; a synthetic paste event is never a pass. Once more with the paste event swallowed before the page sees it, so that
// only the key fallback (`navigator.clipboard.read()`) can take the picture. What proves the paste: the page's own message about a picture (no AI is set up in this vault, and
// the intro of the page does not say it), which only a read of the picture gives. The negative case: the same paste into a note that is open in another pane
// must not be taken (the page is not the tab in front) and must not be stopped.
const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';
const TAKEN = /This is a picture|Das ist ein Bild/;
const importText = (page) =>
  page.evaluate((sel) => document.querySelector(sel)?.textContent ?? "", `${VIEW} .rz-bon-import`);

/** A small PNG on the system clipboard; false where the clipboard refuses it. */
const putPicture = (page) =>
  page.evaluate(async () => {
    try {
      const c = document.createElement("canvas");
      c.width = c.height = 8;
      c.getContext("2d").fillRect(0, 0, 8, 8);
      const blob = await new Promise((done) => c.toBlob(done, "image/png"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      return true;
    } catch {
      return false;
    }
  });

/**
 * What a Ctrl+V needs, for the log and for the wait. The checks of `front` and `dialog` mirror `mine()` in src/ui/pasteListener.ts (the page's tab is `mod-active`,
 * no dialog on top), `bound` is the mark `bindPaste` sets on the page root (the listener is bound in an effect after the render), `focus` is the element the
 * check put the focus on. `window` (document.hasFocus) is only logged: it can stay false for good in a headed run with another window in front.
 */
const readiness = (page, focusSel) =>
  page.evaluate(
    ([sel, focusSel]) => {
      const content = document.querySelector(sel);
      const want = focusSel ? document.querySelector(focusSel) : null;
      return {
        window: document.hasFocus(),
        front: !!content?.closest(".workspace-leaf")?.classList.contains("mod-active"),
        bound: !!content?.querySelector(".rz-bon-seite-fokus"),
        dialog: !!document.querySelector(".modal-container, .rz-fenster-grund"),
        focus: want ? document.activeElement === want : true,
      };
    },
    [VIEW, focusSel],
  );
const missing = (r) => ["front", "bound", "focus"].filter((k) => !r[k]).concat(r.dialog ? ["no dialog"] : []);

/**
 * Waits until the real key can reach the page, polling the conditions of `readiness` (no fixed sleep, at most 10 s), after bringing the window to the front.
 * Returns the first and the last state and how long it waited, so that a flake the wait cures still shows which condition was false and for how long (#598).
 */
async function untilReady(page, focusSel) {
  await page.bringToFront().catch(() => {});
  const start = Date.now();
  const first = await readiness(page, focusSel);
  let last = first;
  while (missing(last).length && Date.now() - start < 10000) {
    await page.waitForTimeout(50);
    last = await readiness(page, focusSel);
  }
  return { first, last, waitedMs: Date.now() - start };
}

/** The real Ctrl+V now; whether the page took the picture within a few seconds (4 s; how long it took is logged). */
async function keyTakes(page, what, problems, focusSel) {
  const ready = await untilReady(page, focusSel);
  console.log(`paste ${what}: before the key ${JSON.stringify(ready)}`);
  if (missing(ready.last).length)
    problems.push(
      `${what}: not ready for the key after ${ready.waitedMs} ms: ${missing(ready.last).join(", ")} missing`,
    );
  const sent = Date.now();
  await page.keyboard.press("Control+V");
  const ok = await page
    .waitForFunction(
      (sel) => /This is a picture|Das ist ein Bild/.test(document.querySelector(sel)?.textContent ?? ""),
      `${VIEW} .rz-bon-import`,
      { timeout: 4000 },
    )
    .then(
      () => true,
      () => false,
    );
  console.log(`paste ${what}: ${ok ? "taken" : "not taken"} ${Date.now() - sent} ms after the key`);
  return ok;
}

/** Where the paste event of the key lands and what is focused, for the log (a miss can then be told from a listener that ignored it). */
const watchPaste = (page) =>
  page.evaluate(() => {
    window.__pasteSeen = [];
    const d = (n) => `${n?.nodeName}.${String(n?.className).slice(0, 40)}`;
    document.addEventListener(
      "paste",
      (e) => window.__pasteSeen.push(`target ${d(e.target)}, focus ${d(document.activeElement)}`),
      {
        capture: true,
      },
    );
  });

export async function checkReceiptPaste({ page, problems, freshImport }) {
  const real = await putPicture(page);
  console.log(`paste: the picture is on the system clipboard: ${real}`);
  if (!real) problems.push("the picture could not be put on the system clipboard, the paste checks prove nothing");
  const card = page.locator(`${VIEW} .rz-bon-gewaehlt`);
  const zone = page.locator(`${VIEW} .rz-bon-zone`);
  const taken = async (what, act, focusSel) => {
    await freshImport(page);
    if (TAKEN.test(await importText(page)))
      problems.push(`${what}: the import step says it read a picture before the paste`);
    await act();
    const ok = real && (await keyTakes(page, what, problems, focusSel));
    console.log(
      `paste ${what}: taken ${ok} (paste events: ${JSON.stringify(await page.evaluate(() => window.__pasteSeen))})`,
    );
    if (!ok) problems.push(`Ctrl+V ${what} did not take the picture`);
    return ok;
  };
  await freshImport(page);
  await watchPaste(page);
  const text = () => page.locator(`${VIEW} .rz-bon-import .rz-ue-info`).click();
  // 1. Onto the import step: a click on plain text of the page, then the key (what the owner does).
  await taken("after a click on plain text of the page", text);
  // The card of the chosen file shows it, in place of the drop zone; Remove gives the zone back (#537).
  console.log(`chosen-file card after the paste: ${await card.count()}, drop zone: ${await zone.count()}`);
  if ((await card.count()) !== 1) problems.push("no card of the chosen file after a paste");
  if ((await zone.count()) !== 0) problems.push("the drop zone stays while a file is chosen");
  if (/Pasted picture|Eingefügtes Bild/.test((await card.textContent()) ?? "") === false)
    problems.push("the card does not say it is a pasted picture");
  await card.locator("button").click();
  if ((await zone.count()) !== 1 || (await card.count()) !== 0) problems.push("Remove did not give the drop zone back");

  // 1b. After the drop zone opened the file chooser of the device and it was dismissed (no file given), then a click on plain text, then nothing but the key.
  await taken("after the file chooser was dismissed", async () => {
    const chooser = page.waitForEvent("filechooser", { timeout: 5000 });
    await zone.click();
    await chooser;
    await page.waitForTimeout(300);
  });
  await taken("after a click on plain text following the dismissed file chooser", async () => {
    const chooser = page.waitForEvent("filechooser", { timeout: 5000 });
    await zone.click();
    await chooser;
    await text();
  });
  // 1c. Focus on the leaf around the page (what Obsidian leaves after a click on the page), not inside it (#537).
  await taken(
    "with the focus on the leaf around the page",
    async () => {
      await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        el.tabIndex = -1;
        el.focus();
      }, VIEW);
      if (!(await page.evaluate((sel) => document.activeElement === document.querySelector(sel), VIEW)))
        problems.push("the focus could not be put on the leaf around the page, the check proves nothing");
    },
    VIEW,
  );
  // 1d. The paste event swallowed before the page sees it (as where the platform raises none): only the key fallback can take the picture (#548).
  await freshImport(page);
  await page.evaluate(() => {
    window.__swallow = (e) => e.stopImmediatePropagation();
    window.addEventListener("paste", window.__swallow, true);
  });
  await taken("by the key fallback alone (the paste event swallowed)", text);
  await page.evaluate(() => window.removeEventListener("paste", window.__swallow, true));
  // The focus: a pointerdown on plain text puts it on the page root, which has no ring.
  await freshImport(page);
  await text();
  const root = await page.evaluate((sel) => {
    const a = document.activeElement;
    const css = a ? getComputedStyle(a) : undefined;
    return {
      tab: a?.getAttribute("tabindex"),
      inPage: !!a?.closest(sel),
      ring: (css?.outlineStyle !== "none" && css?.outlineWidth !== "0px") || (css?.boxShadow ?? "none") !== "none",
    };
  }, VIEW);
  console.log(`focus after a click on plain text: ${JSON.stringify(root)}`);
  if (root.tab !== "-1" || !root.inPage)
    problems.push("a click on plain text did not leave the focus on the page root");
  if (root.ring) problems.push("the page root shows a focus ring");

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
