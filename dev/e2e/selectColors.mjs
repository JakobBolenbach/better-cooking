// The open list of a select box (#560): Obsidian paints `.dropdown option` with its own background, so a plugin mode that differs from
// Obsidian's theme gave dark text on a dark list. A test cannot see the native popup, but the popup takes its colors from the computed style
// of the options: for every Obsidian theme x plugin mode x palette the first option of every select box on the settings page must have the
// select's own colors and a contrast of at least 4.5:1. Throws with the failing combinations.
const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';
const ID = "better-cooking";

export async function checkSelectColors({ page }) {
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "settings" }), ID);
  await page.waitForSelector(VIEW, { state: "visible" });
  await page.locator(`${VIEW} [data-row="ai"]`).click({ timeout: 15000 });
  await page.waitForSelector(`${VIEW} select.dropdown`, { state: "attached" });
  const bad = [];
  let boxes = 0;
  for (const obsidianTheme of ["moonstone", "obsidian"]) {
    await page.evaluate((t) => app.changeTheme(t), obsidianTheme);
    for (const [mode, palette] of [
      ["hell", "kitchen"],
      ["dunkel", "kitchen"],
      ["hell", "calm"],
      ["dunkel", "calm"],
      ["hell", "obsidian"],
      ["dunkel", "obsidian"],
    ]) {
      const rows = await page.evaluate(
        ([view, m, p]) => {
          const root = document.querySelector(`${view} [data-rz-theme]`) ?? document.querySelector("[data-rz-theme]");
          root.setAttribute("data-rz-theme", m);
          root.setAttribute("data-rz-palette", p);
          // Only opaque rgb()/rgba() is measured; anything else (color(), transparency) counts as a problem below.
          const lum = (rgb) => {
            const m = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(rgb);
            if (!m || (m[4] !== undefined && Number(m[4]) !== 1)) return NaN;
            const c = m.slice(1, 4).map((v) => {
              const x = Number(v) / 255;
              return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
          };
          return [...root.querySelectorAll("select")].map((s) => {
            const o = s.querySelector("option");
            const [so, oo] = [getComputedStyle(s), getComputedStyle(o)];
            const [a, b] = [lum(oo.color), lum(oo.backgroundColor)].sort((x, y) => y - x);
            return {
              sameBg: so.backgroundColor === oo.backgroundColor,
              sameFg: so.color === oo.color,
              bg: oo.backgroundColor,
              fg: oo.color,
              ratio: (a + 0.05) / (b + 0.05),
            };
          });
        },
        [VIEW, mode, palette],
      );
      boxes = Math.max(boxes, rows.length);
      for (const r of rows)
        if (!r.sameBg || !r.sameFg || !(r.ratio >= 4.5))
          bad.push(
            `Obsidian ${obsidianTheme}, plugin ${mode}/${palette}: option ${r.fg} on ${r.bg}, ${r.ratio.toFixed(2)}:1`,
          );
    }
  }
  if (!boxes) throw new Error("no select box found on the settings page");
  console.log(`select colors: ${boxes} select box(es), 12 combinations, ${bad.length} problem(s)`);
  if (bad.length) throw new Error(bad.join("; "));
  await page.evaluate((id) => app.plugins.plugins[id].open({ page: "settings" }), ID); // render again: the attributes set above are gone
}
