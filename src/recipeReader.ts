// Reads the notes of the recipe folder for the view: parses each note (again only when it changed) and resolves its
// images and timeline graphic to resource paths or SVG text.
import type { App, TFile } from "obsidian";
import type BetterCookingPlugin from "./main";
import { isRecipeFile } from "./folder";
import { parseRecipe } from "./parse";
import { assumptionInfo } from "./assumptionState";
import { confirmOffer, shownImportState } from "./assumptionWrite";
import type { NoteFormat } from "./noteFormat";
import type { Recipe, RecipeView } from "./types";

/**
 * What the view takes from the assumption markers (ADR 0011): the import state and reason as shown (cards, recipe page)
 * and what the recipe page needs for the assumption line. Derived each time; nothing stored.
 */
export function assumptionsOf(
  text: string,
  format: NoteFormat,
): Pick<RecipeView, "assumptions" | "importState" | "importError"> {
  const info = assumptionInfo(text, format);
  const offer = confirmOffer(text, format);
  const shown = shownImportState(text, format);
  // Only notes with an import state show the line and the button; a note without one is no import (ADR 0011).
  if (!info.present || !offer.imported) return shown;
  return {
    ...shown,
    assumptions: {
      assumed: info.assumed,
      total: info.total,
      confirmed: info.confirmed,
      others: offer.othersRemain,
      stepsHash: offer.stepsHash,
    },
  };
}

export class RecipeReader {
  private cache = new Map<string, { mtime: number; r: RecipeView }>();

  constructor(
    private app: App,
    private plugin: BetterCookingPlugin,
  ) {}

  /** Every note of the recipe folder (failure notes included), in vault order; a note that cannot be read is left out. */
  async read(): Promise<RecipeView[]> {
    const files = this.app.vault
      .getMarkdownFiles()
      .filter((f) => !this.plugin.lists.isListNote(f.path) && isRecipeFile(f.path, this.plugin.resolvedFolder()));
    const fresh: RecipeView[] = [];
    for (const f of files) {
      const c = this.cache.get(f.path);
      if (c && c.mtime === f.stat.mtime) {
        fresh.push(c.r);
        continue;
      }
      try {
        const text = await this.app.vault.cachedRead(f);
        const format = this.plugin.noteFormat();
        const r = parseRecipe(f.path, text, f.stat.mtime, format.fields);
        const view = { ...(await this.resolve(r, f)), ...assumptionsOf(text, format) };
        this.cache.set(f.path, { mtime: f.stat.mtime, r: view });
        fresh.push(view);
      } catch (e) {
        console.error("Better Cooking: could not read", f.path, e);
      }
    }
    for (const k of [...this.cache.keys()]) if (!files.some((f) => f.path === k)) this.cache.delete(k);
    return fresh;
  }

  /** Resolve images and timeline graphic to resource paths or SVG text. */
  private async resolve(r: Recipe, f: TFile): Promise<RecipeView> {
    const file = (target?: string) => (target ? this.app.metadataCache.getFirstLinkpathDest(target, f.path) : null);
    const src = (target?: string) => {
      const d = file(target);
      return d ? this.app.vault.getResourcePath(d) : undefined;
    };
    let timelineSvg: string | undefined;
    const svg = file(r.timeline);
    if (svg && svg.stat.size < 400_000) {
      try {
        timelineSvg = await this.app.vault.cachedRead(svg);
      } catch {
        /* ohne Grafik */
      }
    }
    return {
      ...r,
      imageSrc: src(r.image),
      imageSrcs: r.images.map((b) => src(b)).filter((x): x is string => !!x),
      timelineSvg,
    };
  }
}
