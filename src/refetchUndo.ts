// Undo of "Fetch again" and of feedback (#176): the note goes back exactly as it was before the write, but only if it still
// is exactly what the write made. The cover address that was remembered goes back too, and a cover image the write
// downloaded goes to the trash unless something links to it. Depends on Obsidian; tested in tests/refetchUndo.test.ts.
import { Notice, TFile } from "obsidian";
import type BetterCookingPlugin from "./main";
import { noticeWithAction } from "./notice";
import { applyFailed } from "./improveApply";
import { tr } from "./i18n";

/** What `Refetcher.apply` hands over so the write can be taken back. */
export interface Merged {
  before: string;
  after: string;
  /** The cover image the write downloaded (its path), if any. */
  cover?: string;
  /** The cover address remembered for the note before the write (`undefined`: none). */
  coverWas?: string;
}

/**
 * Does anything link to the file? Other notes by the cache; the note itself only by the text it has after the undo (its
 * own cache entry may still be the one of the write).
 */
function linked(plugin: BetterCookingPlugin, cover: TFile, note: string, text: string): boolean {
  const links = plugin.app.metadataCache.resolvedLinks ?? {};
  return Object.entries(links).some(([from, l]) => from !== note && cover.path in l) || text.includes(cover.name);
}

/** Takes the write back; false if the note changed since (then nothing is touched). */
export async function undoRefetch(plugin: BetterCookingPlugin, file: TFile, merged: Merged): Promise<boolean> {
  let done = false;
  await plugin.app.vault.process(file, (cur) => {
    if (cur !== merged.after) return cur;
    done = true;
    return merged.before;
  });
  if (!done) return false;
  const coverUrls = { ...plugin.settings.coverUrls };
  if (merged.coverWas === undefined) delete coverUrls[file.path];
  else coverUrls[file.path] = merged.coverWas;
  await plugin.save({ coverUrls }).catch((e: unknown) => console.error("Better Cooking: cover address", e));
  const cover = merged.cover ? plugin.app.vault.getAbstractFileByPath(merged.cover) : null;
  if (cover instanceof TFile && !linked(plugin, cover, file.path, merged.before))
    await plugin.app.fileManager.trashFile(cover).catch(() => undefined);
  return true;
}

/** The notice after a write by "Fetch again" or feedback: it says so and offers Undo. */
export function offerRefetchUndo(plugin: BetterCookingPlugin, path: string, message: string, merged: Merged) {
  const file = plugin.app.vault.getAbstractFileByPath(path);
  const run = async () => {
    try {
      new Notice(
        tr(file instanceof TFile && (await undoRefetch(plugin, file, merged)) ? "refetchUndone" : "improvedUndoStale"),
      );
    } catch (e) {
      new Notice(applyFailed(e));
    }
  };
  noticeWithAction(message, file instanceof TFile ? { label: tr("undo"), run: () => void run() } : undefined, 10_000);
}
