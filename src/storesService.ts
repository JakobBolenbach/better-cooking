// The Stores note (issue #238, ADR 0012) in the vault: reading it and one change at a time. A thin layer over src/storesNote.ts and
// src/storesEdit.ts; which file it is, is decided like for the lists (`ListFiles.choice("storesNote")` in src/listFiles.ts). Every change is
// one `vault.process` that finds its lines again by their text and checks what the page saw, so a note that changed in the meantime (sync,
// the user) is never overwritten with old text; the result says why nothing was written. Tested in tests/storesService.test.ts.
import { Notice, type App } from "obsidian";
import { errorText } from "./failedText";
import { tr } from "./i18n";
import type { ListFiles } from "./listFiles";
import { defaultMatches } from "./listNoteResolve";
import { NOTE_WORDS, type NoteLang } from "./noteFormat";
import type { EditReason } from "./noteEdit";
import { feedStoresNote, type FeedRequest, type FeedSummary } from "./receiptFeedWrite";
import { editStoresNote, type EditResult, type LinkResolves, type StoresEdit } from "./storesEdit";
import {
  applyPlace,
  checkPlaceChange,
  frontMatterOf,
  readPlace,
  type Place,
  type PlaceChange,
  type PlaceField,
} from "./storesPlace";
import { detectNoteLang, linesOf } from "./storesNote";
import { idKey, type StopUse } from "./stops";
import type { MergeInput, MergeResult } from "./stopsMerge";
import { planStops, type PlanStops } from "./stopsPlan";
import { applySearchIds, readSearchIds } from "./stopsSearchIds";
import { mergeStopsText, pruneFarText } from "./stopsWrite";
import { changeNote, findFile } from "./vaultNames";

/** What the service needs from the plugin. */
export interface StoresHost {
  app: App;
  noteLang: () => NoteLang;
  lists: Pick<ListFiles, "settle" | "storesPath">;
  /** Stores the path of the note in the settings (a note under a name that is no default is only found that way). */
  pin: (path: string) => Promise<void> | void;
}

export class StoresNotes {
  constructor(private host: StoresHost) {}

  private get vault() {
    return this.host.app.vault;
  }

  private get heading() {
    return `# ${NOTE_WORDS[this.host.noteLang()].storesNote}\n`;
  }

  /** Text of the note for the page; empty without a note. */
  async read(): Promise<string> {
    await this.host.lists.settle();
    const file = findFile(this.vault, this.host.lists.storesPath());
    return file ? this.vault.cachedRead(file) : "";
  }

  /** Does a link target of a Source cell lead to a note of the vault, as Obsidian resolves it from the Stores note (ADR 0014, part 5)? */
  private resolves(path: string): LinkResolves {
    return (target) => !!this.host.app.metadataCache.getFirstLinkpathDest(target, path);
  }

  /**
   * One change of the page: the new text and why it was or was not written (undefined if writing failed). A missing note is created
   * (with its title) only by a change that writes something.
   */
  async edit(edit: StoresEdit): Promise<EditResult | undefined> {
    await this.host.lists.settle();
    const path = this.host.lists.storesPath();
    const lang = this.host.noteLang();
    try {
      if (!findFile(this.vault, path)) {
        const would = editStoresNote(this.heading, edit, lang, this.resolves(path));
        if (would.reason !== "written") return { text: "", reason: would.reason };
        await this.pinIfNeeded(path);
      }
      let reason = "noop" as EditResult["reason"];
      const text = await changeNote(this.vault, path, (before) => {
        const r = editStoresNote(before || this.heading, edit, lang, this.resolves(path));
        reason = r.reason;
        return r.text;
      });
      return { text, reason };
    } catch (e) {
      new Notice(tr("storesFailed", { error: errorText(e) }));
      return undefined;
    }
  }

  /** A name that is no default name (the defaults are held by recipes) is stored with the first write, so it is found again. */
  private async pinIfNeeded(path: string): Promise<void> {
    if (defaultMatches([path.slice(path.lastIndexOf("/") + 1)], "storesNote").length === 0) await this.host.pin(path);
  }

  /**
   * The price book rows of a receipt (ADR 0014, part 6) in one write on the Stores note: the rows are worked out on the text as it is at that
   * moment (src/receiptFeedWrite.ts). A missing note is never created (a receipt feeds only through a stop, and a stop is in the note).
   */
  async feedReceipt(req: FeedRequest): Promise<FeedSummary> {
    await this.host.lists.settle();
    const path = this.host.lists.storesPath();
    if (!findFile(this.vault, path)) return { added: 0, updated: 0, removed: 0, skipped: 0, noStop: true };
    let summary!: FeedSummary;
    await changeNote(this.vault, path, (before) => {
      const out = feedStoresNote(before, req, this.host.noteLang());
      summary = out.summary;
      return out.text;
    });
    return summary;
  }

  /** Place, place coordinates and radius from the front matter of the note (ADR 0012 D2); the defaults without a note. */
  async place(): Promise<Place> {
    await this.host.lists.settle();
    const file = findFile(this.vault, this.host.lists.storesPath());
    if (!file) return readPlace(undefined);
    // The metadata cache reads real YAML, so it decides whenever it has an entry for the note (an entry without front matter, or one for
    // YAML Obsidian rejects, means no place); the text is the fallback only for a note the cache has no entry for yet.
    const entry = this.host.app.metadataCache.getFileCache(file);
    return readPlace(entry ? (entry.frontmatter ?? {}) : frontMatterOf(linesOf(await this.vault.cachedRead(file))));
  }

  /**
   * Merges a radius search result into the stops table in one write and records the ids of the rows the search added in the front matter
   * list `stops-search` (only this key, through `processFrontMatter`); only rows in that list can be removed by a later search. The table is
   * written first: when the list write fails, rows stay out of the list, which is the safe side (they are never removed).
   */
  async mergeSearch(
    input: Omit<MergeInput, "written">,
  ): Promise<{ result: MergeResult; reason: EditReason } | undefined> {
    await this.host.lists.settle();
    const path = this.host.lists.storesPath();
    const lang = this.host.noteLang();
    try {
      if (!findFile(this.vault, path)) await this.pinIfNeeded(path);
      let out: ReturnType<typeof mergeStopsText> | undefined;
      let before: string[] = [];
      await changeNote(this.vault, path, (text) => {
        before = readSearchIds(frontMatterOf(linesOf(text)));
        out = mergeStopsText(text || this.heading, input, lang);
        return out.text;
      });
      const file = findFile(this.vault, path);
      if (!out || !file) return undefined;
      if (out.result.written.join("\n") !== before.join("\n"))
        await this.host.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
          applySearchIds(fm, out!.result.written);
        });
      return { result: out.result, reason: out.reason };
    } catch (e) {
      new Notice(tr("storesFailed", { error: errorText(e) }));
      return undefined;
    }
  }

  /**
   * Writes place, coordinates or radius (only the fields given) into the front matter, through `processFrontMatter` and only the keys of
   * those fields. A value that is not allowed writes nothing and names the field; a missing note is created with its title. After the place is
   * written the rows of earlier places go (`pruneFar`); `pruned` is their number, and a failing removal never turns a written place into a failure.
   */
  async setPlace(change: PlaceChange): Promise<{ written: boolean; invalid?: PlaceField; pruned?: number }> {
    const checked = checkPlaceChange(change);
    if (!checked.ok) return { written: false, invalid: checked.field };
    await this.host.lists.settle();
    const path = this.host.lists.storesPath();
    let keep: number | undefined;
    try {
      if (!findFile(this.vault, path)) {
        await this.pinIfNeeded(path);
        await changeNote(this.vault, path, (t) => t || this.heading);
      }
      const file = findFile(this.vault, path);
      if (!file) return { written: false };
      const text = await this.vault.cachedRead(file);
      const lang = detectNoteLang(linesOf(text)) ?? this.host.noteLang();
      const c = checked.change;
      // A change of the radius alone removes only rows outside both the old and the new radius.
      if (c.radius !== undefined && c.text === undefined && c.coords === undefined)
        keep = Math.max(c.radius, readPlace(frontMatterOf(linesOf(text))).radius);
      await this.host.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
        applyPlace(fm, lang, c);
      });
    } catch (e) {
      new Notice(tr("storesFailed", { error: errorText(e) }));
      return { written: false };
    }
    return { written: true, pruned: await this.pruneFar(path, keep) };
  }

  /**
   * After the user changed place or radius: removes the rows of earlier places that carry nothing of the user (src/storesPrune.ts) in one write and their ids from
   * `stops-search`, and gives their number. The note is read first: when no row goes nothing is written. Only called from `setPlace`, never from a read; a failure
   * leaves the rows where they are (they are harmless) and says 0.
   */
  private async pruneFar(path: string, radius: number | undefined): Promise<number> {
    try {
      const file = findFile(this.vault, path);
      if (!file) return 0;
      const text = await this.vault.read(file);
      const lang = detectNoteLang(linesOf(text)) ?? this.host.noteLang();
      if (!pruneFarText(text, lang, radius).gone.length) return 0;
      let gone: ReturnType<typeof pruneFarText>["gone"] = [];
      await changeNote(this.vault, path, (before) => {
        const out = pruneFarText(before, lang, radius);
        gone = out.gone;
        return out.text;
      });
      const keys = new Set(gone.map((r) => idKey(r.stop.chainId, r.stop.id ?? "")));
      const now = findFile(this.vault, path);
      if (gone.length && now)
        await this.host.app.fileManager.processFrontMatter(now, (fm: Record<string, unknown>) => {
          applySearchIds(
            fm,
            readSearchIds(fm).filter((k) => !keys.has(k)),
          );
        });
      return gone.length;
    } catch {
      return 0;
    }
  }

  /** The stops the planner sees: the stops table and the legacy store sections, each store once (ADR 0012 D4); reads only. */
  async stops(): Promise<PlanStops> {
    return planStops(await this.read());
  }

  /** Switches Use of one row of the stops table as the page read it (`raw`, `nth` of a `StopRow`); no other cell changes. */
  setStopUse(row: { raw: string; nth: number }, use: StopUse): Promise<EditResult | undefined> {
    return this.edit({ kind: "stopUse", raw: row.raw, nth: row.nth, use });
  }

  /** Opens the note itself in a tab (for power users); creates it with its title if missing, never over existing text. */
  async open(): Promise<void> {
    await this.host.lists.settle();
    const path = this.host.lists.storesPath();
    if (!findFile(this.vault, path)) await changeNote(this.vault, path, (t) => t || this.heading);
    const file = findFile(this.vault, path);
    if (file) await this.host.app.workspace.getLeaf("tab").openFile(file);
  }
}
