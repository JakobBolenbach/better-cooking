// What the migration to prices per chain would change, for the dialog and for the service (issue #327, ADR 0012 D15): the stop rows to add with their
// `Use` (by the id rule of D4), the sections that change or go, the notes to merge into the chain's note and the notes to trash after it, the
// notes that are rewritten in place, damaged notes with what is rescued and what is not, chains that stay blocked (a note of another owner at the
// chain's path), notes whose chain cannot be told, conflicting product choices, and how many hand prices and choices name a store of a chain (they
// stay as they are and read as the chain). Nothing is merged or dropped silently. Pure, no Obsidian, no clock (today is passed in). Tested in
// tests/migratePlan.test.ts.

import { chainOf } from "./chains";
import { keyerOf, type ChainKeyer } from "./chainKeys";
import type { OldNote } from "./chainNotes";
import { migrateStoresText, type StoresMigration } from "./migrateStores";
import { planNotes, type ChainMerge, type NotesMigration } from "./migrateNotes";
import type { NoteLang } from "./noteFormat";
import { parseProductChoices, type ProductChoice } from "./productChoices";
import type { ChainSource } from "./chains/types";
import { parseStoresNote } from "./storesNote";

/** Two choices for one item and product at stores of one chain that disagree; the later row wins (src/productChoices.ts). */
export interface ChoiceConflict {
  item: string;
  product: string;
  chain: string;
  /** Each store and what it says, in note order. */
  says: { store: string; choice: ProductChoice["choice"] }[];
}

export interface MigrationPlan {
  stores: StoresMigration;
  notes: NotesMigration;
  conflicts: ChoiceConflict[];
  /** Hand price rows and product choices whose Store cell names a store of a chain: unchanged, read as the chain. */
  readAsChain: { prices: number; choices: number };
  /** A digest of the texts the plan was made from: a run that finds another one changed since the dialog showed it and asks again. */
  basis: string;
  /** Nothing to switch: no section of the beta to convert, no row to add, no note to merge (a note that only waits to be trashed again is no reason for the banner, see `retry`). */
  empty: boolean;
  /** Old notes an earlier run listed as left that only wait to go to the trash again: a quiet hint with its own action, not the banner. */
  retry: string[];
}

/** The choices of one item and product that two stores of one chain answer differently. */
export function choiceConflicts(choices: readonly ProductChoice[], keyer: ChainKeyer): ChoiceConflict[] {
  const groups = new Map<string, ChoiceConflict>();
  for (const c of choices) {
    const ref = keyer.refOf(c.store);
    if (!ref) continue;
    const key = [c.item.toLowerCase().trim(), c.product.toLowerCase().trim(), ref.id].join("\n");
    const g = groups.get(key) ?? { item: c.item, product: c.product, chain: ref.name, says: [] };
    g.says.push({ store: c.store, choice: c.choice });
    groups.set(key, g);
  }
  return [...groups.values()].filter((g) => new Set(g.says.map((s) => s.choice)).size > 1 && g.says.length > 1);
}

/** A digest (FNV-1a, 32 bit, over UTF-16 units) of the texts a plan is made from, in a fixed order. */
export function basisOf(
  storesText: string,
  old: readonly OldNote[],
  chains: Readonly<Record<string, string | undefined>>,
): string {
  let h = 0x811c9dc5;
  const feed = (t: string) => {
    for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0;
    h = Math.imul(h ^ 0x1f, 0x01000193) >>> 0;
  };
  feed(storesText);
  feed(
    [...old]
      .sort((a, b) => a.path.localeCompare(b.path))
      .flatMap((n) => [n.path, n.text])
      .join("\u0001"),
  );
  feed(
    Object.keys(chains)
      .sort()
      .flatMap((id) => [id, chains[id] ?? ""])
      .join("\u0001"),
  );
  return h.toString(16);
}

/** What the migration would do to this Stores note and these prices notes (see the head). */
export function planMigration(
  storesText: string,
  old: readonly OldNote[],
  chains: Readonly<Record<string, string | undefined>>,
  targets: (chain: ChainSource) => string,
  today: string,
  lang: NoteLang,
): MigrationPlan {
  const stores = migrateStoresText(storesText, lang);
  const notes = planNotes(old, chains, targets, chainOf, today, stores.regions);
  const keyer = keyerOf(storesText);
  const choices = parseProductChoices(storesText);
  const note = parseStoresNote(storesText);
  const readAsChain = {
    prices: note.prices.filter((p) => p.row && keyer.refOf(p.fields.store)).length,
    choices: choices.filter((c) => keyer.refOf(c.store)).length,
  };
  // A chain that stays blocked by a note of another owner, and a note whose chain cannot be told, are named in the dialog but are no reason for the banner.
  const retryOnly = (m: ChainMerge) => !m.sources.length && !m.regionsOnly;
  const empty = !stores.sections.length && !stores.added.length && !notes.merges.some((m) => !retryOnly(m));
  return {
    stores,
    notes,
    conflicts: choiceConflicts(choices, keyer),
    readAsChain,
    basis: basisOf(storesText, old, chains),
    empty,
    retry: notes.merges.filter(retryOnly).flatMap((m) => m.retry),
  };
}
