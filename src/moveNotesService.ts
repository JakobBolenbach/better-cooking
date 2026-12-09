// The command "Move my notes into Better Cooking" (ADR 0015) in the vault: reads what lies where (`plan`), and after the user's confirmation pins the paths
// in use, moves one item at a time with Obsidian's `fileManager.renameFile` (so links follow, if the user has that on), checks that the stored path is the
// new one, and keeps the "unfinished move" mark for the pair Stores note and prices folder. Nothing is deleted, no target is overwritten, an interrupted run
// is valid and a second run continues. The decisions are src/moveNotesPlan.ts. Tested in tests/moveNotesService.test.ts.
import { Notice, normalizePath, type App, type TAbstractFile } from "obsidian";
import { errorText } from "./failedText";
import { tr } from "./i18n";
import type { ListFiles } from "./listFiles";
import type { ListKind } from "./listNoteResolve";
import type { NoteLang } from "./noteFormat";
import type { PriceCatalogs } from "./priceCatalogService";
import type { Settings } from "./settings";
import {
  hasPair,
  planMove,
  type ReceiptMove,
  rebaseJob,
  rebaseKeys,
  type MoveItem,
  type MoveKind,
  type ReceiptFound,
} from "./moveNotesPlan";
import { ensureFolder, findFile, findFolder, pathTaken } from "./vaultNames";

export interface MoveHost {
  app: App;
  noteLang: () => NoteLang;
  lists: Pick<ListFiles, "settle" | "shoppingListPath" | "mealPlanPath" | "storesPath" | "cardsPath">;
  catalogs: Pick<PriceCatalogs, "existingFolder">;
  settings: () => Settings;
  save: (change: Partial<Settings>) => Promise<void>;
  /** The recipe folder in use (`resolvedFolder`). */
  recipeFolder: () => string;
  /** The marked receipts of every place (ADR 0014; `ReceiptsService.markedReceipts`). */
  receipts: () => Promise<ReceiptFound[]>;
}

/** What the dialog shows and the run uses. */
export interface MovePlan {
  items: MoveItem[];
  /** A mark of an earlier run is set and its old prices folder is gone: the run only clears it. */
  clearMark: boolean;
  /** Obsidian updates links on a move (its setting), so the dialog can say so. `undefined`: not known. */
  updatesLinks: boolean | undefined;
}

export interface MoveResult {
  moved: number;
  /** The path where a move failed; the run stopped there. */
  failedAt?: string;
}

const NOTE_KEYS: Partial<Record<MoveKind, ListKind>> = {
  shoppingList: "shoppingList",
  mealPlan: "mealPlan",
  storesNote: "storesNote",
  cardsNote: "cardsNote",
};

export class MoveNotes {
  constructor(private host: MoveHost) {}

  private get vault() {
    return this.host.app.vault;
  }

  /** The note or folder of each kind that is there now. */
  private existing(): Partial<Record<MoveKind, string>> {
    const h = this.host;
    const out: Partial<Record<MoveKind, string>> = {};
    const note = (kind: MoveKind, path: string) => {
      const file = findFile(this.vault, path);
      if (file) out[kind] = file.path;
    };
    note("shoppingList", h.lists.shoppingListPath());
    note("mealPlan", h.lists.mealPlanPath());
    note("storesNote", h.lists.storesPath());
    note("cardsNote", h.lists.cardsPath());
    // The prices folder: where the mark says it was, as long as that folder is there (an interrupted run, even if a second folder stands at the target), else next to the Stores note.
    const marked = this.markedFolder();
    const prices = marked ?? h.catalogs.existingFolder();
    if (prices) out.prices = prices;
    // The top level of the vault is no folder to move.
    const recipes = h.recipeFolder();
    if (recipes && findFolder(this.vault, recipes) !== null) out.recipes = findFolder(this.vault, recipes) ?? recipes;
    return out;
  }

  /** The folder the mark of an unfinished run points at, if it is still there. */
  private markedFolder(): string | null {
    const mark = this.host.settings().moveUnfinished;
    return typeof mark === "string" && mark ? findFolder(this.vault, mark) : null;
  }

  /** The mark goes only when the old prices folder is gone: a blocked prices move keeps it, so the pair is not split for good. */
  private markDone(): boolean {
    return !!this.host.settings().moveUnfinished && this.markedFolder() === null;
  }

  /** Links in other notes to a note, or to anything inside a folder. */
  private linksTo(path: string, folder: boolean): number {
    const links = this.host.app.metadataCache?.resolvedLinks ?? {};
    const inside = (p: string) => (folder ? p.startsWith(`${path}/`) : p === path);
    let n = 0;
    for (const [from, to] of Object.entries(links)) {
      if (inside(from)) continue;
      for (const [target, count] of Object.entries(to)) if (inside(target)) n += count;
    }
    return n;
  }

  async plan(): Promise<MovePlan> {
    await this.host.lists.settle();
    const from = this.existing();
    const receipts = await this.host.receipts();
    const items = planMove({
      receipts,
      lang: this.host.noteLang(),
      from,
      taken: (p) =>
        this.vault.getAbstractFileByPath(normalizePath(p)) ? "exact" : pathTaken(this.vault, p) ? "case" : null,
      linksTo: (p, f) => this.linksTo(p, f),
    });
    const config = (this.vault as unknown as { getConfig?: (k: string) => unknown }).getConfig?.("alwaysUpdateLinks");
    return {
      items,
      clearMark: this.markDone(),
      updatesLinks: typeof config === "boolean" ? config : undefined,
    };
  }

  /** The settings key and the new value of a moved item, written when the user's settings did not follow the rename. */
  private async settle(m: MoveItem) {
    const h = this.host;
    const s = h.settings();
    const key = NOTE_KEYS[m.kind];
    const fresh: Partial<Settings> = {};
    if (key && s[key] !== m.to) fresh[key] = m.to;
    if (m.kind === "recipes") {
      if (s.folder !== m.to || s.folderAuto) Object.assign(fresh, { folder: m.to, folderAuto: false });
      // Whether Obsidian sends a rename event for every file inside a moved folder is not relied on: the keys that are paths follow here.
      const covers = rebaseKeys(s.coverUrls, m.from, m.to);
      if (JSON.stringify(covers) !== JSON.stringify(s.coverUrls)) fresh.coverUrls = covers;
      const records = Object.fromEntries(
        Object.entries(s.listRecipes).map(([list, rs]) => [list, rebaseKeys(rs, m.from, m.to)]),
      );
      if (JSON.stringify(records) !== JSON.stringify(s.listRecipes)) fresh.listRecipes = records;
      // The same for the paths in open jobs: a proposal never follows a rename by itself, and a note waits for its event.
      const jobs = s.jobs.map((j) => rebaseJob(j, m.from, m.to));
      if (JSON.stringify(jobs) !== JSON.stringify(s.jobs)) fresh.jobs = jobs;
    } else if (key === "shoppingList" || key === "mealPlan" || key === "storesNote" || key === "cardsNote") {
      const records = rebaseKeys(s.listRecipes, m.from, m.to);
      if (JSON.stringify(records) !== JSON.stringify(s.listRecipes)) fresh.listRecipes = records;
    }
    if (Object.keys(fresh).length) await h.save(fresh);
  }

  /** The paths in use are explicit from now on, so nothing follows a layout that changes while the move runs. */
  private async pin(items: readonly MoveItem[]) {
    const s = this.host.settings();
    const fresh: Partial<Settings> = {};
    for (const m of items) {
      const key = NOTE_KEYS[m.kind];
      if (key && !s[key].trim()) fresh[key] = m.from;
      if (m.kind === "recipes" && s.folderAuto) Object.assign(fresh, { folder: m.from, folderAuto: false });
    }
    if (Object.keys(fresh).length) await this.host.save(fresh);
  }

  /** One receipt: the note, then the original it links, then the link in the note, so a note never points at nothing if the run stops between the two. */
  private async moveReceipt(r: ReceiptMove): Promise<boolean> {
    const h = this.host.app;
    const note = findFile(this.vault, r.note);
    if (!note) return false;
    if (r.noteTo) {
      await ensureFolder(this.vault, r.noteTo.slice(0, r.noteTo.lastIndexOf("/")));
      await h.fileManager.renameFile(note, r.noteTo);
    }
    const original = r.original && findFile(this.vault, r.original.from);
    if (!r.original || !original) return true;
    await ensureFolder(this.vault, r.original.to.slice(0, r.original.to.lastIndexOf("/")));
    await h.fileManager.renameFile(original, r.original.to);
    // Links follow only if Obsidian is set to update them: the field is set here in any case.
    const now = findFile(this.vault, r.noteTo ?? r.note);
    if (now)
      await h.fileManager.processFrontMatter(now, (fm: Record<string, unknown>) => {
        fm.original = `[[${r.original?.to}]]`;
      });
    return true;
  }

  /** Does every note and original of the item lie at its target now? */
  private reached(m: MoveItem): boolean {
    return (m.receipts ?? []).every(
      (r) => (!r.noteTo || !!findFile(this.vault, r.noteTo)) && (!r.original || !!findFile(this.vault, r.original.to)),
    );
  }

  /** `receiptsFolder` is set after the move, and only if every receipt of every place reached the target: never a pin at a place the receipts did not reach. */
  private async pinReceipts(items: readonly MoveItem[]) {
    const all = items.filter((m) => m.kind === "receipts");
    if (!all.length || all.some((m) => m.collision || m.blocked || !this.reached(m))) return;
    if (this.host.settings().receiptsFolder !== all[0].to) await this.host.save({ receiptsFolder: all[0].to });
  }

  /** Moves what the plan shows, one at a time. Stops at the first failure; what was moved stays moved. */
  async run(plan: MovePlan): Promise<MoveResult> {
    const todo = plan.items.filter((m) => !m.collision);
    const pair = hasPair(plan.items);
    const prices = todo.find((m) => m.kind === "prices");
    let moved = 0;
    let at = "";
    try {
      await this.pin(todo);
      let marked = false;
      for (const m of todo) {
        // The mark before the first of the pair, so an interrupted run between the two never lets a fetch make a second prices folder.
        if (pair && !marked && (m.kind === "storesNote" || m.kind === "prices") && prices) {
          await this.host.save({ moveUnfinished: prices.from });
          marked = true;
        }
        if (m.kind === "receipts") {
          for (const r of m.receipts ?? []) {
            at = r.note;
            if (await this.moveReceipt(r)) moved++;
          }
          continue;
        }
        at = m.from;
        const file: TAbstractFile | null = m.folder ? this.vault.getFolderByPath(m.from) : findFile(this.vault, m.from);
        if (!file) continue;
        const cut = m.to.lastIndexOf("/");
        await ensureFolder(this.vault, m.to.slice(0, cut));
        await this.host.app.fileManager.renameFile(file, m.to);
        await this.settle(m);
        moved++;
      }
      await this.pinReceipts(plan.items);
      // The pair is whole again (both moved now, or the Stores note was moved by the run before): the mark goes.
      if (this.markDone()) await this.host.save({ moveUnfinished: "" });
    } catch (e) {
      new Notice(tr("moveFailed", { path: at, error: errorText(e) }));
      return { moved, failedAt: at };
    }
    return { moved };
  }
}
