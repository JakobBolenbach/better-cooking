// The question before an AI is removed (#572), in the view and in Obsidian's settings tab, in the real Obsidian: it opens,
// it is visible, and Escape closes only the question (the page or the settings window stays). Two AIs are added for it and
// taken away again through the plugin, so the vault is as it was.
const ID = "better-cooking";

/** Two AIs, the first with a key in the fixed slot of the first AI (so its question carries the note on other vaults). */
async function addTwo(page, add) {
  await page.evaluate(() => app.secretStorage.setSecret("better-cooking-ai-key", "e2e-throwaway"));
  await add();
}

async function cleanUp(page) {
  await page.evaluate(async (id) => {
    const s = app.plugins.plugins[id].aiService;
    for (const p of [...s.profiles()]) await s.remove(p.id);
    app.secretStorage.setSecret("better-cooking-ai-key", "");
  }, ID);
}

/** Settings > "AI and import" of the view is open: the question for the first and for another AI, Escape, one real removal. */
export async function checkAiRemoveInView({ page, shot, view }) {
  const add = page.locator(`${view} [data-ki-add]`);
  await addTwo(page, async () => {
    await add.click();
    await page.waitForTimeout(300);
    await add.click();
    await page.waitForTimeout(300);
  });
  try {
    const bins = page.locator(`${view} [data-ki-bin]`);
    if ((await bins.count()) !== 2) throw new Error(`AI remove question: ${await bins.count()} AIs listed, expected 2`);
    const ask = page.locator(`${view} [data-ki-ask]`);
    for (const [i, name] of [
      [0, "first"],
      [1, "other"],
    ]) {
      await bins.nth(i).click();
      await page.waitForTimeout(300);
      if ((await ask.count()) !== 1 || !(await ask.isVisible()))
        throw new Error(`AI remove question (${name}): not visible`);
      const text = await ask.textContent();
      const note = text.includes("another vault");
      if (note !== (i === 0)) throw new Error(`AI remove question (${name}): note on other vaults is ${note}: ${text}`);
      await shot(`settings-ai-remove-${name}`);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      const listShown = await page.locator(`${view} #rz-set-aiList`).isVisible();
      if ((await ask.count()) !== 0 || !listShown)
        throw new Error(
          `AI remove question (${name}): Escape left ${await ask.count()} question(s), list shown: ${listShown}`,
        );
      const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-ki-bin"));
      if (!focused) throw new Error(`AI remove question (${name}): the focus did not return to the bin`);
    }
    // One real removal through the question.
    await bins.nth(1).click();
    await ask.locator("button").first().click();
    await page.waitForTimeout(400);
    if ((await bins.count()) !== 1) throw new Error("AI remove question: the confirmed removal did not remove the AI");
    console.log("ai remove question in the view: ok (opens, visible, Escape closes only the question)");
  } finally {
    await cleanUp(page);
  }
}

/** Obsidian's settings tab of the plugin is open in `target` (a popout window or the main window): the same, and what Escape does there. */
export async function checkAiRemoveInTab({ page, target, snap, problems, tag }) {
  const add = target.locator("[data-ki-add]").first();
  try {
    await addTwo(page, async () => {
      await add.click();
      await target.waitForTimeout(400);
      await add.click();
      await target.waitForTimeout(400);
    });
    const bins = target.locator("[data-ki-bin]");
    if ((await bins.count()) !== 2)
      return problems.push(`${tag}: AI remove question in the tab: ${await bins.count()} AIs, expected 2`);
    const ask = target.locator(".rz-tab-ki-frage");
    for (const [i, name] of [
      [0, "first"],
      [1, "other"],
    ]) {
      await bins.nth(i).click();
      await target.waitForTimeout(300);
      if ((await ask.count()) !== 1 || !(await ask.isVisible())) {
        problems.push(`${tag}: AI remove question in the tab (${name}) is not visible`);
        return;
      }
      await snap(`obsidian-settings-ai-remove-${name}`);
      await target.keyboard.press("Escape");
      await target.waitForTimeout(400);
      const open = !target.isClosed() && (await target.locator("[data-ki-bin]").count()) > 0;
      const left = open ? await ask.count() : -1;
      console.log(
        `ESCAPE in the settings tab (${tag}, ${name}): settings ${open ? "stay open" : "CLOSED"}, questions left: ${left}`,
      );
      if (!open || left !== 0) {
        problems.push(
          `${tag}: Escape on the question in the settings tab: settings ${open ? "open" : "closed"}, ${left} question(s) left`,
        );
        return;
      }
    }
  } finally {
    await cleanUp(page);
  }
}
