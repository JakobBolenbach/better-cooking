// "That's right" (confirm the added steps) on the recipe page (ADR 0011) inside Obsidian: one compare-and-set write inside
// `vault.process` (the pure rules are in src/assumptionWrite.ts) that refuses while an improvement runs for the note,
// and Undo that takes it back only while the note is exactly what the write made. Tested in
// tests/assumptionService.test.ts with a fake vault.
import { Notice, TFile } from "obsidian";
import type BetterCookingPlugin from "./main";
import { confirmAssumptions } from "./assumptionWrite";
import { letGo } from "./processor";
import { noticeWithAction } from "./notice";
import { readField } from "./noteFormat";
import { readFrontmatter } from "./parse";
import { undoEdit } from "./recipeEdit";
import { errorText } from "./failedText";
import { tr } from "./i18n";

/** Is an improvement running for the note, or does a proposal for it wait for a look? */
function improving(plugin: BetterCookingPlugin, text: string): boolean {
  const job = readField(readFrontmatter(text).fm, plugin.noteFormat().fields, "job");
  const id = typeof job === "string" ? job.trim() : "";
  return !!id && plugin.settings.jobs.some((j) => j.id === id && j.improve === true && !letGo(j));
}

const WHY = {
  nothing: "assumptionsNotConfirmed",
  running: "assumptionsNotConfirmed",
  changed: "assumptionsChanged",
  foreign: "assumptionsForeign",
  format: "assumptionsFormat",
} as const;

/**
 * Confirms the assumptions of the note at `path`, if its steps still are those the page showed (`seen`, their hash).
 * Tells the user what happened; true if it wrote.
 */
export async function confirmNoteAssumptions(
  plugin: BetterCookingPlugin,
  path: string,
  seen: string,
): Promise<boolean> {
  const file = plugin.app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile)) return false;
  const format = plugin.noteFormat();
  let token: { before: string; after: string } | undefined;
  let why: keyof typeof WHY = "nothing";
  try {
    await plugin.app.vault.process(file, (cur) => {
      if (improving(plugin, cur)) {
        why = "running";
        return cur;
      }
      const r = confirmAssumptions(cur, format, seen);
      if (!r.ok) {
        why = r.why;
        return cur;
      }
      token = { before: cur, after: r.text };
      return r.text;
    });
  } catch (e) {
    new Notice(tr("changeFailed", { file: file.basename, error: errorText(e) }));
    return false;
  }
  if (!token) {
    new Notice(tr(WHY[why]));
    return false;
  }
  const written = token;
  noticeWithAction(
    tr("assumptionsConfirmed"),
    { label: tr("undo"), run: () => void undo(plugin, file, written) },
    10_000,
  );
  return true;
}

async function undo(plugin: BetterCookingPlugin, file: TFile, token: { before: string; after: string }) {
  try {
    let done = false;
    await plugin.app.vault.process(file, (cur) => {
      const before = undoEdit(cur, token);
      done = before !== undefined;
      return before ?? cur;
    });
    new Notice(tr(done ? "assumptionsUndone" : "undoStale"));
  } catch (e) {
    new Notice(tr("changeFailed", { file: file.basename, error: errorText(e) }));
  }
}
