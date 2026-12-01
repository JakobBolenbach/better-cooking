// "Assumptions are right" on the recipe page (ADR 0011) inside Obsidian: one compare-and-set write inside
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

/** Confirms the assumptions of the note at `path`. Tells the user what happened; true if it wrote. */
export async function confirmNoteAssumptions(plugin: BetterCookingPlugin, path: string): Promise<boolean> {
  const file = plugin.app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile)) return false;
  const format = plugin.noteFormat();
  let token: { before: string; after: string } | undefined;
  try {
    await plugin.app.vault.process(file, (cur) => {
      const next = improving(plugin, cur) ? null : confirmAssumptions(cur, format);
      if (next === null || next === cur) return cur;
      token = { before: cur, after: next };
      return next;
    });
  } catch (e) {
    new Notice(tr("changeFailed", { file: file.basename, error: errorText(e) }));
    return false;
  }
  if (!token) {
    new Notice(tr("assumptionsNotConfirmed"));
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
