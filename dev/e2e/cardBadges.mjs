// The badges of the recipe cards in the real Obsidian (#702): a few recipes of the throwaway vault get a status and an import
// state, the overview is photographed and the run fails if the badges of a card lie on each other or leave the picture. The
// notes are written back afterwards.

/** [status, import state] per card, by note language. Discarded recipes are not on the overview, so none is here. */
const CASES = {
  en: [
    ["proven", "partial"],
    ["proven", "failed"],
    ["proven", "done"],
  ],
  de: [
    ["bewaehrt", "teilweise"],
    ["bewaehrt", "fehler"],
    ["bewaehrt", "fertig"],
  ],
};

/** Writes the cases into the first recipes of the vault; returns the paths and their previous texts. */
function setStates(page, cases) {
  return page.evaluate(async (cases) => {
    const files = app.vault
      .getMarkdownFiles()
      .filter((f) => f.path.startsWith("Recipes/"))
      .sort((a, b) => a.path.localeCompare(b.path))
      .slice(0, cases.length);
    const before = [];
    for (const [i, f] of files.entries()) {
      before.push([f.path, await app.vault.read(f)]);
      await app.fileManager.processFrontMatter(f, (m) => {
        [m.status, m.import] = cases[i];
      });
    }
    return before;
  }, cases);
}

/** What is wrong with the badges of the cards on the page, and how many cards have a check and a second badge. */
function measure(view) {
  const problems = [];
  let pairs = 0;
  for (const row of document.querySelectorAll(`${view} .rz-karte-marken`)) {
    const title = row.closest(".rz-karte").querySelector(".rz-karte-titel").textContent;
    const frame = row.closest(".rz-karte-bild").getBoundingClientRect();
    const badges = [...row.children].map((el) => ({ el, r: el.getBoundingClientRect() }));
    for (const { el, r } of badges) {
      const icon = el.querySelector("svg")?.getBoundingClientRect();
      if (!icon?.width || !icon?.height) problems.push(`${title}: ${el.className} has no visible icon`);
      if (r.left < frame.left || r.right > frame.right || r.top < frame.top || r.bottom > frame.bottom)
        problems.push(`${title}: ${el.className} leaves the picture`);
    }
    if (badges.length !== 2) continue;
    if (badges[0].el.classList.contains("rz-marke-bewaehrt")) pairs++;
    const [a, b] = badges.map((x) => x.r);
    if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
      problems.push(`${title}: the two badges overlap`);
  }
  return { problems, pairs };
}

export async function shootCardBadges({ page, shot, view }) {
  const lang = await page.evaluate(() => (localStorage.getItem("language") === "de" ? "de" : "en"));
  const before = await setStates(page, CASES[lang]);
  try {
    const rows = page.locator(`${view} .rz-karte-marken .rz-marke-bewaehrt`);
    await rows.nth(2).waitFor({ state: "attached", timeout: 8000 });
    // One shot each for "partial" and "failed". The middle of the view: the bars of Obsidian mobile cover the edges.
    const both = page.locator(`${view} .rz-karte-marken .rz-marke-bewaehrt + .rz-marke`);
    for (const [i, name] of ["overview-card-badges", "overview-card-badges-second"].entries()) {
      await both.nth(i).evaluate((el) => el.closest(".rz-karte").scrollIntoView({ block: "center" }));
      await page.waitForTimeout(400);
      await shot(name);
    }
    const { problems, pairs } = await page.evaluate(measure, view);
    if (pairs < 2) problems.push(`only ${pairs} cards show the check next to a second badge`);
    if (problems.length) throw new Error(`card badges: ${problems.join("; ")}`);
  } finally {
    await page.evaluate(async (before) => {
      for (const [path, text] of before) await app.vault.process(app.vault.getAbstractFileByPath(path), () => text);
    }, before);
    await page.waitForTimeout(500);
  }
}
