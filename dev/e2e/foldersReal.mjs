// `pnpm e2e:folders`: the folders of ADR 0015 in the real Obsidian, two runs in throwaway vaults: (1) an existing vault in the old layout (the vault of `pnpm e2e`):
// nothing moves by itself and data.json gets no path; the command "Move my notes into Better Cooking" shows its preview and moves everything with
// Obsidian's file manager, links follow; (2) a new install (no data.json, empty vault): the tree is derived and no path is written. Screenshots and the checks
// go to dev/e2e/.run/folders. Local dev tool, not part of CI and not part of `pnpm e2e`. Env: BC_E2E_PORT (default 9335), UI_LANG, HEADLESS=0, SKIP_BUILD=1.
// It touches nothing outside dev/e2e/.run.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { ensureObsidian, setupVault, startObsidian } from "./obsidian.mjs";
import { ready, waitForPlugin } from "./shoot.mjs";

const repo = path.resolve(import.meta.dirname, "..", "..");
const runDir = path.join(import.meta.dirname, ".run");
const out = path.join(runDir, "folders");
const port = Number(process.env.BC_E2E_PORT ?? 9335);
const lang = process.env.UI_LANG ?? "en";
const de = lang === "de";
const ID = "better-cooking";
const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';

if (process.env.SKIP_BUILD !== "1") {
  const build = spawnSync("pnpm", ["build"], { cwd: repo, stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);
}
const appDir = await ensureObsidian();
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const problems = [];
const check = (ok, what) => {
  console.log(ok ? "ok  " : "FAIL", what);
  if (!ok) problems.push(what);
};
const dataJson = (vault) =>
  JSON.parse(fs.readFileSync(path.join(vault, ".obsidian", "plugins", ID, "data.json"), "utf8"));
const walk = (dir, base = dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p, base) : [path.relative(base, p).split(path.sep).join("/")];
  });
const notDot = (p) => !p.startsWith(".obsidian/");

/** Starts Obsidian on the prepared vault, runs `scenario(page, vault)`, stops it. */
async function session(name, vault, userdata, scenario) {
  const obsidian = await startObsidian({
    appDir,
    userdata,
    port,
    logFile: path.join(runDir, `obsidian-folders-${name}.log`),
    headless: process.env.HEADLESS !== "0",
  });
  try {
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const page = browser
      .contexts()
      .flatMap((c) => c.pages())
      .find((p) => p.url().startsWith("app://obsidian.md"));
    if (!page) throw new Error("no Obsidian window");
    const errors = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await ready(page, lang);
    await waitForPlugin(page, name);
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.evaluate(() => app.changeTheme("moonstone"));
    try {
      await scenario(page, vault);
    } catch (e) {
      console.error("console errors of Obsidian:", errors.slice(0, 5));
      throw e;
    }
    const own = errors.filter((e) => /better-cooking|Better Cooking/i.test(e));
    check(own.length === 0, `${name}: no plugin error in the console${own.length ? ` (${own[0]})` : ""}`);
  } finally {
    obsidian.stop();
    await new Promise((r) => setTimeout(r, 1500));
  }
}

const shot = (page, name) => page.screenshot({ path: path.join(out, `${name}.png`) });
const state = (page) =>
  page.evaluate((id) => {
    const p = app.plugins.plugins[id];
    return {
      layout: p.lists.layout.current(),
      folder: p.resolvedFolder(),
      list: p.lists.shoppingListPath(),
      stores: p.lists.storesPath(),
      cards: p.lists.cardsPath(),
      noteLang: p.noteLang(),
      plan: p.lists.mealPlanPath(),
      settings: p.settings,
    };
  }, ID);

// 1. An existing vault in the old layout.
{
  const { vault, userdata } = setupVault(repo, runDir, lang);
  const list = de ? "Einkaufsliste.md" : "Shopping list.md";
  const plan = de ? "Wochenplan.md" : "Meal plan.md";
  const stores = de ? "Läden.md" : "Stores.md";
  const cardsName = de ? "Kundenkarten.md" : "Loyalty cards.md";
  // A card (so the note counts as the cards note) and a note of the user that links to the list and to a recipe.
  fs.writeFileSync(path.join(vault, cardsName), "# Cards\n\n## Shop\n- Number: 4006381333931\n- Type: EAN-13\n");
  const recipe = fs.readdirSync(path.join(vault, "Recipes")).find((f) => f.endsWith(".md"));
  fs.writeFileSync(
    path.join(vault, "Notiz.md"),
    `Siehe [[${list.replace(/\.md$/, "")}]] und [[${recipe.replace(/\.md$/, "")}]].\n`,
  );
  const before = walk(vault).filter(notDot).sort();
  const dataBefore = fs.readFileSync(path.join(vault, ".obsidian", "plugins", ID, "data.json"), "utf8");
  await session("old", vault, userdata, async (page) => {
    // Links follow a move only if Obsidian is set to update them (the dialog says so); the throwaway vault turns it on.
    await page.evaluate(() => app.vault.setConfig("alwaysUpdateLinks", true));
    const s = await state(page);
    check(s.layout === "old", "old vault: the layout is the old one");
    check(
      s.folder === "Recipes" && s.settings.folderAuto === false,
      "old vault: the recipe folder is the explicit Recipes",
    );
    check(s.list === list && s.stores === stores && s.cards === cardsName, "old vault: the notes are found at the top");
    check(!fs.existsSync(path.join(vault, "Better Cooking")), "old vault: no folder Better Cooking was made");
    check(
      fs.readFileSync(path.join(vault, ".obsidian", "plugins", ID, "data.json"), "utf8") === dataBefore,
      "old vault: data.json is untouched",
    );
    check(
      JSON.stringify(walk(vault).filter(notDot).sort()) === JSON.stringify(before),
      "old vault: no file moved by itself",
    );
    await page.evaluate((id) => app.plugins.plugins[id].open(), ID);
    await page.waitForSelector(VIEW, { state: "visible" });
    await page.waitForTimeout(1500);
    await shot(page, "old-1-overview-before");
    // The command: preview first.
    // Obsidian puts a modal into the active window; a settings popout that is open (the plugin's tab) would take it.
    await page.evaluate(() => app.setting?.close?.());
    await page.waitForTimeout(800);
    await page.evaluate(() => app.commands.executeCommandById("better-cooking:move-notes"));
    await page.waitForSelector(".modal-container .modal", { state: "visible" });
    await page.waitForTimeout(500);
    await shot(page, "old-2-preview");
    // The dialog at 390 px and in the dark theme as well (the window is only narrowed here, not Obsidian's mobile emulation, which `pnpm e2e` covers for the pages).
    for (const [w, h, theme] of [
      [1400, 900, "obsidian"],
      [390, 844, "obsidian"],
      [390, 844, "moonstone"],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await page.evaluate((t) => app.changeTheme(t), theme);
      await page.waitForTimeout(500);
      await shot(page, `old-2-preview-${w}-${theme === "obsidian" ? "dark" : "light"}`);
      const box = await page.locator(".modal").boundingBox();
      check(!!box && box.x >= 0 && box.x + box.width <= w + 1, `the dialog fits the window at ${w} px (${theme})`);
    }
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.evaluate(() => app.changeTheme("moonstone"));
    await page.waitForTimeout(300);
    const lines = await page.locator(".modal ul li").allInnerTexts();
    check(lines.length >= 8, `old vault: the preview lists the moves and the warnings (${lines.length} lines)`);
    check(
      lines.some((l) => l.includes(list) && l.includes(`Better Cooking/${list}`)),
      "old vault: the preview names the old and the new path of the list",
    );
    check(!fs.existsSync(path.join(vault, "Better Cooking")), "old vault: the preview moved nothing");
    // An open job that waits for a review keeps paths in the recipe folder (note, failure note, proposal, target); Obsidian's rename events for the notes inside the folder are recorded.
    await page.evaluate(
      async ([id, name]) => {
        const p = app.plugins.plugins[id];
        window.__renames = [];
        app.vault.on("rename", (f, old) => window.__renames.push(`${old} -> ${f.path}`));
        const job = { id: "rz-e2e-1", input: "x", kind: "text", since: 1, processor: "claude", improve: true };
        await p.save({
          jobs: [
            {
              ...job,
              note: `Recipes/${name}`,
              failedNote: `Recipes/Fehler/${name}`,
              review: { proposal: "Recipes/Verbesserungen/rz-e2e-1.md", target: `Recipes/${name}` },
            },
          ],
        });
      },
      [ID, recipe],
    );
    await page.locator(".modal button.mod-cta").click();
    await page.waitForFunction(() => !document.querySelector(".modal-container .modal"), null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    const after = await state(page);
    check(
      after.list === `Better Cooking/${list}` && after.stores === `Better Cooking/${stores}`,
      "after the move: the list and the Stores note lie in Better Cooking",
    );
    // The folder follows the note language, which an existing data.json without the setting keeps German (migrateSettings).
    check(
      after.cards === `Better Cooking/${after.noteLang === "de" ? "Privat" : "Private"}/${cardsName}`,
      "after the move: the cards note lies in the private folder",
    );
    check(after.folder === "Better Cooking/Recipes", "after the move: the recipe folder is Better Cooking/Recipes");
    check(after.settings.moveUnfinished === "", "after the move: no unfinished mark");
    // The paths in the open job followed the folder, whether or not Obsidian sent events for the notes inside.
    const job = (await state(page)).settings.jobs[0];
    check(
      job?.note === `Better Cooking/Recipes/${recipe}` &&
        job.failedNote === `Better Cooking/Recipes/Fehler/${recipe}` &&
        job.review?.target === `Better Cooking/Recipes/${recipe}` &&
        job.review?.proposal === "Better Cooking/Recipes/Verbesserungen/rz-e2e-1.md",
      `after the move: the paths in an open job follow the recipe folder (${JSON.stringify(job)})`,
    );
    const events = await page.evaluate(() => window.__renames);
    console.log(`rename events during the move (${events.length}): ${events.join("; ")}`);
    await page.evaluate((id) => app.plugins.plugins[id].open(), ID);
    await page.waitForTimeout(1500);
    await shot(page, "old-3-overview-after");
    // Links follow: the note of the user (a short link, as Obsidian writes it) resolves to the moved files.
    const linked = await page.evaluate(() => Object.keys(app.metadataCache.resolvedLinks["Notiz.md"] ?? {}));
    check(
      linked.includes(`Better Cooking/${list}`) && linked.includes(`Better Cooking/Recipes/${recipe}`),
      `after the move: the links of the note of the user resolve to the moved files (${linked.join(", ")})`,
    );
    check(
      !fs.existsSync(path.join(vault, "Recipes")) && !fs.existsSync(path.join(vault, de ? "Preise" : "Prices")),
      "after the move: nothing is left at the old places",
    );
    check(
      fs.existsSync(path.join(vault, "Better Cooking", de ? "Preise" : "Prices", "Aldi Nord.md")),
      "after the move: the prices folder came with the Stores note",
    );
    check(walk(vault).filter(notDot).length === before.length, "after the move: no file is gone and none is new");
    // The second run has nothing to do.
    await page.evaluate(() => app.commands.executeCommandById("better-cooking:move-notes"));
    await page.waitForTimeout(800);
    check(
      (await page.locator(".modal-container .modal").count()) === 0,
      "a second run has nothing to move (no dialog)",
    );
    await shot(page, "old-4-second-run");
  });
  const moved = walk(vault).filter(notDot).sort();
  console.log("files after the move:", moved.length);
}

// 2. A new install: no data.json, an empty vault.
{
  const { vault, userdata } = setupVault(repo, runDir, lang);
  for (const f of walk(vault).filter(notDot)) fs.rmSync(path.join(vault, f));
  for (const d of fs.readdirSync(vault).filter((n) => n !== ".obsidian"))
    fs.rmSync(path.join(vault, d), { recursive: true, force: true });
  fs.rmSync(path.join(vault, ".obsidian", "plugins", ID, "data.json"));
  await session("new", vault, userdata, async (page) => {
    const s = await state(page);
    check(s.layout === "tree", "new install: the layout is the tree");
    check(
      s.folder === "Better Cooking/Recipes" && s.settings.folderAuto === true,
      "new install: the recipe folder is automatic and lies in the tree",
    );
    check(
      s.list.startsWith("Better Cooking/") && s.stores.startsWith("Better Cooking/"),
      "new install: the lists and the Stores note go into Better Cooking",
    );
    check(
      s.cards.startsWith(`Better Cooking/${de ? "Privat" : "Private"}/`),
      "new install: the cards note goes into the private folder",
    );
    // Make the notes the plugin makes on its own: the shopping list, the plan and the cards note.
    await page.evaluate(async (id) => {
      const p = app.plugins.plugins[id];
      await p.lists.openShoppingList();
      await p.cards.openNote();
      await p.save({ showWhatsNew: false });
    }, ID);
    await page.waitForTimeout(1200);
    const files = walk(vault).filter(notDot).sort();
    console.log("new install files:", files.join(", "));
    check(
      files.some((f) => f.startsWith("Better Cooking/") && f.includes(de ? "Einkaufsliste" : "Shopping list")),
      "new install: the shopping list was made in Better Cooking",
    );
    check(
      files.every((f) => f.startsWith("Better Cooking/")),
      "new install: no note was made outside Better Cooking",
    );
    const data = dataJson(vault);
    const paths = ["shoppingList", "mealPlan", "storesNote", "cardsNote"].filter((k) => data[k]);
    check(
      paths.length === 0,
      `new install: data.json holds no path (${paths.join(", ") || "none"}) and folderAuto is ${data.folderAuto}`,
    );
    check(data.folderAuto === true, "new install: data.json has folderAuto true");
    // A recipe of the tree can be deleted: the delete service looks in the resolved folder, not in the stored legacy value (ADR 0015 point 2).
    const gone = await page.evaluate(async (id) => {
      const p = app.plugins.plugins[id];
      const path = `${p.resolvedFolder()}/E2E Brot.md`;
      if (!app.vault.getFolderByPath(p.resolvedFolder())) await app.vault.createFolder(p.resolvedFolder());
      await app.vault.create(path, "# E2E Brot\n");
      // The trash goes to the vault's own `.trash`, so the check below can look at the disk.
      app.vault.setConfig("trashOption", "local");
      const pre = await p.deleter.preview(path, false);
      if (!pre.ok) return `refused: ${pre.message}`;
      const res = await p.deleter.run(path, {
        translations: false,
        title: pre.title,
        shown: { files: [], targets: [] },
      });
      return res.ok && res.deleted.includes(path) ? "deleted" : JSON.stringify(res);
    }, ID);
    check(gone === "deleted", `new install: a recipe in Better Cooking/Recipes can be deleted (${gone})`);
    // The disk tells whether the trash really took it: gone from the old path, lying in `.trash`.
    await page.waitForTimeout(500);
    check(
      !fs.existsSync(path.join(vault, "Better Cooking", "Recipes", "E2E Brot.md")) &&
        fs.existsSync(path.join(vault, ".trash", "E2E Brot.md")),
      "new install: the deleted recipe is gone from Better Cooking/Recipes and lies in .trash",
    );
    await page.evaluate((id) => app.plugins.plugins[id].open(), ID);
    await page.waitForSelector(VIEW, { state: "visible" });
    await page.waitForTimeout(1500);
    await shot(page, "new-1-overview");
    await page.evaluate(() => app.workspace.leftSplit?.expand?.());
    await page.waitForTimeout(500);
    await shot(page, "new-2-file-explorer");
    // After a restart of the plugin the layout is still the tree.
    await page.evaluate(async (id) => {
      await app.plugins.disablePlugin(id);
      await app.plugins.enablePlugin(id);
    }, ID);
    await page.waitForTimeout(1500);
    check(
      (await state(page)).layout === "tree",
      "new install: after a restart of the plugin the layout is still the tree",
    );
  });
}

if (problems.length) {
  console.error(`e2e:folders failed: ${problems.length} check(s)\n${problems.join("\n")}`);
  process.exit(1);
}
console.log(`e2e:folders passed, screenshots in ${out}`);
