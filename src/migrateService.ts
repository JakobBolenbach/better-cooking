// The migration to prices per chain in the vault (issue #327, ADR 0012 D15): one explicit action. It reads the Stores note and the prices folder,
// shows what would change (`plan`, src/migratePlan.ts) and does it (`run`): one `vault.process` for the Stores note, then per chain one write of the
// merged note, a read back, and only then the old notes go to the user's trash (`fileManager.trashFile`, recoverable). The merged note lists the
// old notes in its header (`migrated-left:`) in the same write, so a note that cannot be trashed (a failed trash, a read-only file) never blocks the
// chain's fetch, on any device; the entries of the notes that did go are taken out again afterwards. A write that fails or does not read back
// trashes nothing. A note without the plugin marker is never touched. Running it twice changes nothing the second time. Thin layer over
// src/migratePlan.ts, src/migrateStores.ts and src/migrateNotes.ts. Tested in tests/migrateService.test.ts.

import { Notice, TFile, type App } from "obsidian";
import { noteKind } from "./chainNotes";
import { chainOf } from "./chains";
import { errorText } from "./failedText";
import { tr } from "./i18n";
import type { ListFiles } from "./listFiles";
import { mergeCatalogs, sourceOf } from "./migrateNotes";
import { planMigration, type MigrationPlan } from "./migratePlan";
import { migrateStoresText } from "./migrateStores";
import type { NoteLang } from "./noteFormat";
import { todayIso } from "./parse";
import { parseCatalog } from "./priceCatalog";
import { noteLangOf, type PriceCatalogs } from "./priceCatalogService";
import { formatCatalog } from "./priceCatalogWrite";
import { changeNote, findFile } from "./vaultNames";
import type { ChainMerge } from "./migrateNotes";

export interface MigrateHost {
  app: App;
  noteLang: () => NoteLang;
  lists: Pick<ListFiles, "settle" | "storesPath">;
  catalogs: Pick<PriceCatalogs, "readTexts" | "readOld" | "pathOf">;
  now?: () => Date;
}

/** What a run did. */
export interface MigrationResult {
  /** Stop rows added to the stops table. */
  stops: number;
  /** Chains whose note was written (merged or rewritten in place). */
  merged: string[];
  /** Old notes that went to the trash. */
  trashed: string[];
  /** Old notes still in the folder (a failed trash): listed in the chain's note, they block nothing. */
  left: string[];
  /** Chains whose note could not be written or did not read back: their old notes are untouched. */
  failed: string[];
  /** The Stores note could not be changed. */
  storesFailed: boolean;
  /** The Stores note was left as it is because a chain that its sections name regions for was not written: the regions are only taken out of the sections once the chain's note holds them. */
  storesWaiting: boolean;
  /** The chains that hold the Stores note back (a note of another owner, a damaged one, a failed write): the result names them. */
  waitingChains: string[];
  /** The notes were not what the dialog showed (a sync, another device): nothing, or nothing more, was changed; the dialog asks again. */
  changed: boolean;
}

/** What the page needs to show the banner and run the action. */
export interface MigrateApi {
  plan(): Promise<MigrationPlan>;
  /** `basis` is the digest of the plan the user saw (`MigrationPlan.basis`): a run that finds other texts changes nothing and says so. */
  run(basis?: string): Promise<MigrationResult>;
}

const lower = (s: string): string => s.toLowerCase();

export class Migration implements MigrateApi {
  constructor(private host: MigrateHost) {}

  private get vault() {
    return this.host.app.vault;
  }

  private today(): string {
    return todayIso((this.host.now ?? (() => new Date()))());
  }

  private async storesText(): Promise<string> {
    const file = findFile(this.vault, this.host.lists.storesPath());
    return file ? this.vault.cachedRead(file) : "";
  }

  async plan(): Promise<MigrationPlan> {
    await this.host.lists.settle();
    const [stores, old, chains] = await Promise.all([
      this.storesText(),
      this.host.catalogs.readOld(),
      this.host.catalogs.readTexts(),
    ]);
    return planMigration(stores, old, chains, (c) => this.host.catalogs.pathOf(c), this.today(), this.host.noteLang());
  }

  async run(basis?: string): Promise<MigrationResult> {
    const result: MigrationResult = {
      stops: 0,
      merged: [],
      trashed: [],
      left: [],
      failed: [],
      storesFailed: false,
      storesWaiting: false,
      waitingChains: [],
      changed: false,
    };
    const plan = await this.plan();
    if (basis !== undefined && plan.basis !== basis) return { ...result, changed: true };
    if (plan.empty && !plan.retry.length) return result;
    // The chains first: the region lines of the sections are taken out of the Stores note only once the chains' notes hold them (D15, nothing lost).
    for (const m of plan.notes.merges) await this.migrateChain(m, result);
    const waiting = await this.regionsSafe(plan);
    if (waiting.length) {
      result.storesWaiting = true;
      result.waitingChains = waiting;
    } else if (plan.stores.sections.length || plan.stores.added.length) await this.migrateStores(plan, result);
    return result;
  }

  /**
   * Which chains hold the Stores note back: those whose note does not hold a region a store section names (written and read again now). The check goes by the sections' own regions
   * (`plan.stores.regions`), not by what the chains' merges report: a chain that is blocked, damaged or only tries to trash again has no merge that
   * fails, and its section would lose the region lines all the same.
   */
  private async regionsSafe(plan: MigrationPlan): Promise<string[]> {
    const waiting = new Set<string>();
    for (const r of plan.stores.regions) {
      const chain = chainOf(r.chainId);
      const text = chain ? await this.read(this.host.catalogs.pathOf(chain)) : undefined;
      const read = text === undefined ? undefined : parseCatalog(text);
      const holds =
        read?.ok && read.catalog.header.format === "chain" && read.catalog.header.regions?.some((x) => x.id === r.id);
      if (!holds) waiting.add(chain?.name ?? r.chainId);
    }
    return [...waiting];
  }

  /** The Stores note: one `vault.process`, the text computed from what is in the note now. */
  private async migrateStores(plan: MigrationPlan, result: MigrationResult): Promise<void> {
    const path = this.host.lists.storesPath();
    try {
      if (!findFile(this.vault, path)) return;
      await changeNote(this.vault, path, (before) => {
        // A section whose region is not in the checked set appeared since the check (a sync): its region line would be lost, so the note stays.
        const known = new Set(
          plan.stores.regions.map((r) => `${r.chainId}\n${r.id}\n${r.region}\n${r.nextRegion ?? ""}`),
        );
        const now = migrateStoresText(before, this.host.noteLang()).regions;
        if (now.some((r) => !known.has(`${r.chainId}\n${r.id}\n${r.region}\n${r.nextRegion ?? ""}`))) {
          result.storesWaiting = true;
          return before;
        }
        const done = migrateStoresText(before, this.host.noteLang());
        result.stops = done.added.length;
        return done.text;
      });
    } catch (e) {
      result.storesFailed = true;
      new Notice(tr("storesFailed", { error: errorText(e) }));
    }
  }

  /**
   * The text the merge is written as, on top of what the note at the target holds now. A note that is not what the plan saw (a fetch on another
   * device, a sync) is merged in as one more source, whatever kind it is, so its rows are never overwritten without being merged.
   */
  private rebuild(m: ChainMerge, before: string, today: string): string {
    const kind = noteKind(before);
    if (kind === "foreign") return before;
    const lang = noteLangOf(before, this.host.noteLang());
    if (kind === "none" || before === m.basis.target) return formatCatalog(m.catalog, m.chain.name, lang);
    const now = sourceOf({ path: m.target, text: before }, m.chain);
    const sources = [...m.sources.filter((s) => lower(s.path) !== lower(m.target)), now];
    const catalog = mergeCatalogs(m.chain, sources, today, m.catalog.header.migratedLeft ?? [], m.regions);
    return formatCatalog(catalog, m.chain.name, lang);
  }

  private async read(path: string): Promise<string | undefined> {
    const file = findFile(this.vault, path);
    return file ? this.vault.read(file) : undefined;
  }

  /** Are the old notes of the merge still the texts the plan merged? A note that grew since (a sync) is not merged into anything, so it must not go to the trash. */
  private async unchanged(m: ChainMerge): Promise<boolean> {
    for (const [path, text] of Object.entries(m.basis.old)) {
      const file = findFile(this.vault, path);
      if (!file || (await this.vault.read(file)) !== text) return false;
    }
    return true;
  }

  /** One chain: write the merged note, read it back, then trash the old notes; failures leave the old notes where they are. */
  private async migrateChain(m: ChainMerge, result: MigrationResult): Promise<void> {
    const today = this.today();
    if (!(await this.unchanged(m))) {
      result.failed.push(m.chain.name);
      result.changed = true;
      return;
    }
    if (m.sources.length || m.regionsOnly) {
      let written = "";
      try {
        await changeNote(this.vault, m.target, (before) => {
          written = this.rebuild(m, before, today);
          return written;
        });
      } catch (e) {
        result.failed.push(m.chain.name);
        new Notice(tr("storesFailed", { error: errorText(e) }));
        return;
      }
      const back = await this.read(m.target);
      const want = parseCatalog(written);
      const got = back === undefined ? undefined : parseCatalog(back);
      if (
        !want.ok ||
        !got?.ok ||
        got.catalog.header.format !== "chain" ||
        JSON.stringify(got.catalog) !== JSON.stringify(want.catalog)
      ) {
        result.failed.push(m.chain.name);
        return;
      }
      result.merged.push(m.chain.name);
    }
    const left = await this.trashAll([...m.trash, ...m.retry], m.basis.old, result);
    await this.listLeft(m, left);
  }

  /** Trashes the notes that are still notes per store of the beta; returns the paths that stay. */
  private async trashAll(
    paths: readonly string[],
    merged: Readonly<Record<string, string>>,
    result: MigrationResult,
  ): Promise<string[]> {
    const left: string[] = [];
    for (const path of paths) {
      try {
        const file = findFile(this.vault, path);
        if (!file) continue;
        // Only what is still a note of ours of the old kind, with the text that was merged, goes: a note that changed meanwhile stays.
        const text = file instanceof TFile ? await this.vault.read(file) : "";
        if (!(file instanceof TFile) || noteKind(text) !== "old" || (path in merged && text !== merged[path])) {
          left.push(path);
          continue;
        }
        await this.host.app.fileManager.trashFile(file);
        result.trashed.push(path);
      } catch (e) {
        left.push(path);
        new Notice(tr("storesFailed", { error: errorText(e) }));
      }
    }
    result.left.push(...left);
    return left;
  }

  /** The chain's note lists the old notes that stayed (and no others): the entries of the notes that went to the trash are taken out. */
  private async listLeft(m: ChainMerge, left: readonly string[]): Promise<void> {
    const want = [...left];
    try {
      await changeNote(this.vault, m.target, (before) => {
        const read = parseCatalog(before);
        if (!read.ok || noteKind(before) !== "chain") return before;
        const have = read.catalog.header.migratedLeft ?? [];
        if (have.length === want.length && have.every((p, i) => p === want[i])) return before;
        const header = { ...read.catalog.header };
        if (want.length) header.migratedLeft = want;
        else delete header.migratedLeft;
        return formatCatalog({ ...read.catalog, header }, m.chain.name, noteLangOf(before, this.host.noteLang()));
      });
    } catch (e) {
      new Notice(tr("storesFailed", { error: errorText(e) }));
    }
  }
}
