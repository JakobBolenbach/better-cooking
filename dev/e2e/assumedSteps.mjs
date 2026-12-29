// Steps the import added in the real Obsidian (#733, ADR 0011): a note with assumption markers is written into the
// throwaway vault. The run fails unless the recipe page shows one calm box, "Show" puts the focus and the ring on the
// first marked step below the bar, a tap elsewhere ends the ring, "That's right" writes the confirmation and leaves the
// focus on the confirmed line, and the card in the overview carries the calm badge without a warning. The note is
// deleted afterwards.
import path from "node:path";

const WORDS = {
  en: {
    type: "type: recipe",
    state: "import: done",
    steps: "Steps",
    why: "Assumption: time not shown",

    show: "Show the first added step",
    confirm: "That's right, confirm the added steps",
  },
  de: {
    type: "typ: rezept",
    state: "import: fertig",
    steps: "Schritte",
    why: "Annahme: Zeit nicht gezeigt",

    show: "Ersten ergänzten Schritt zeigen",
    confirm: "Stimmt so, ergänzte Schritte bestätigen",
  },
};

/** Eight long steps, the last three assumed: the first marked one lies below the fold on a phone and on a desktop. */
function note(w) {
  const step = "Stir the dough slowly until it is smooth, then cover the bowl and let it rest for a while. ".repeat(2);
  const steps = Array.from({ length: 8 }, (_, i) => `${i + 1}. ${step}(${i < 5 ? "Video 0:12" : w.why})`);
  return `---\n${w.type}\n${w.state}\n---\n\n# E2E added steps\n\n## ${w.steps}\n\n${steps.join("\n")}\n`;
}

const FIRST = 5;

/** Where the focus is, and how the step "Show" leads to looks and lies. */
function focusState([view, index]) {
  const step = document.querySelector(`${view} .rz-schritt[data-schritt="${index}"]`);
  const bar = document.querySelector(`${view} .rz-detail-leiste`).getBoundingClientRect();
  const r = step.getBoundingClientRect();
  return {
    onStep: document.activeElement === step,
    ring: getComputedStyle(step).outlineStyle !== "none",
    below: r.top >= bar.bottom - 1,
    seen: r.top < window.innerHeight - 80,
  };
}

export async function checkAssumedSteps({ page, view, out, tag, lang, problems, pluginId }) {
  const w = WORDS[lang] ?? WORDS.en;
  const file = "Recipes/E2E added steps.md";
  const fail = (text) => problems.push(`${tag}: added steps: ${text}`);
  const shot = async (name) => {
    await page.screenshot({ path: path.join(out, `${tag}-${name}.png`) });
    console.log("shot", path.join(out, `${tag}-${name}.png`));
  };
  const open = async (start) => {
    await page.evaluate(([id, s]) => app.plugins.plugins[id].open(s), [pluginId, start]);
    await page.waitForTimeout(900);
  };
  await page.evaluate(async ([f, text]) => void (await app.vault.create(f, text)), [file, note(w)]);
  try {
    await page.waitForTimeout(800);
    await open({ page: "overview" });
    const card = page.locator(`${view} .rz-karte`).filter({ hasText: "E2E added steps" });
    await card.scrollIntoViewIfNeeded({ timeout: 8000 });
    if ((await card.locator(".rz-marke-ergaenzt").count()) !== 1) fail("the card has no calm badge");
    if (await card.locator(".rz-marke-import").count()) fail("the card warns");
    await shot("added-steps-card");

    await open({ recipe: file });
    const box = page.locator(`${view} div.rz-hinweis.rz-annahmen`);
    await box.waitFor({ timeout: 8000 });
    const boxes = await page.locator(`${view} .rz-detail .rz-hinweis`).count();
    if (boxes !== 1) fail(`${boxes} hint boxes`);
    await box.scrollIntoViewIfNeeded();
    await shot("added-steps-box");

    await box.getByRole("button", { name: w.show }).click();
    await page.waitForTimeout(600);
    const shown = await page.evaluate(focusState, [view, FIRST]);
    if (!shown.onStep || !shown.ring || !shown.below || !shown.seen) fail(`after Show ${JSON.stringify(shown)}`);
    await shot("added-steps-shown");

    await page.locator(`${view} .rz-schritt[data-schritt="${FIRST + 1}"]`).click();
    const left = await page.evaluate(focusState, [view, FIRST]);
    if (left.onStep || left.ring) fail("the ring stays after a tap elsewhere");

    await box.getByRole("button", { name: w.confirm }).click();
    const done = page.locator(`${view} p.rz-annahmen`);
    await done.waitFor({ timeout: 8000 });
    await page.waitForTimeout(600);
    const after = await page.evaluate(
      async ([f, v]) => ({
        focus: document.activeElement === document.querySelector(`${v} p.rz-annahmen`),
        text: await app.vault.read(app.vault.getAbstractFileByPath(f)),
      }),
      [file, view],
    );
    if (!after.focus) fail("the focus is not on the confirmed line");
    // Either name: it follows the note language set in the plugin.
    if (!/assumptions_confirmed|annahmen_bestaetigt/.test(after.text)) fail("the confirmation is not in the note");
    await done.scrollIntoViewIfNeeded();
    await shot("added-steps-confirmed");
  } finally {
    // The toast with "Undo" would lie over the next shots.
    await page.evaluate(async (f) => {
      await app.vault.delete(app.vault.getAbstractFileByPath(f));
      document.querySelectorAll(".notice").forEach((n) => n.remove());
    }, file);
    await page.waitForTimeout(800);
  }
}
