// The Stores note part of the migration to prices per chain (issue #327, ADR 0012 D15): a store section of the beta with a chain becomes a row of the
// stops table, and only the lines the plugin owned there (`- Chain:`, `- Market:`, `- Region:`, `- Next region:`, `- Prices:`) are taken out of the
// section. A section left empty goes; a Place, Distance or Tip line and any text of the user stay with their heading. The row keeps the old store
// name in the Store column and the chain in the Chain column, so the name of a hand price or a product choice still reads as the chain (D8); a
// market line whose id fits its chain becomes the row's Id (the label becomes the address) with `Use` = `yes`, a section without a valid id
// becomes a row without an id with `Use` = `auto` (D4). A market that is a stop of the table already is not added a second time (its lines are
// still taken out of the section, nothing is in them that the row lacks). A section that has a market line and no chain stays as it is.
// The price book and the product choices are not rewritten. Pure, no Obsidian: one text in, one text out, so the service can run it inside
// one `vault.process`. Tested in tests/migrateStores.test.ts.

import type { RegionEntry } from "./chainRegions";
import { chainOf } from "./chains";
import { editLines } from "./noteEdit";
import { readToken } from "./priceCatalogCells";
import type { NoteLang } from "./noteFormat";
import { PRICE_HEADINGS } from "./storesCells";
import { setLine, type OwnedKind } from "./storesChain";
import { fenced, parseStoresNote, storeId, storeSections } from "./storesNote";
import { foldName } from "./shopPrices";
import { sectionEnd } from "./noteSections";
import { idKey, readStopsLines, type Stop } from "./stops";
import { legacyStop } from "./stopsPlan";
import { applyStopsMerge } from "./stopsWrite";

/** What the migration of the Stores note did (or would do). */
export interface StoresMigration {
  text: string;
  /** The rows added to the stops table, in note order. */
  added: Stop[];
  /** Sections of the beta whose market is a stop of the table already: no row added. */
  kept: string[];
  /** Of those, the sections whose name is not a store name of the table: the name stays as a row without market number, so prices and choices that use it still read as the chain. */
  aliased: string[];
  /** Every section converted: its name, and whether the section went (nothing but the owned lines was in it). */
  sections: { name: string; gone: boolean }[];
  /** Sections with a market line and no chain: left as they are. */
  unconverted: string[];
  /** The regions the sections named (`- Region:`, `- Next region:`) by chain and market id: they go into the chain's note (`regions:`), the table has no column for them. */
  regions: SectionRegion[];
}

export interface SectionRegion extends RegionEntry {
  chainId: string;
}

/** The owned lines taken out of a converted section, the last first so that every line is found by its kind. */
const OWNED: readonly OwnedKind[] = ["nextRegion", "region", "prices", "market", "chain"];

const NAMES = (name: string): boolean => !PRICE_HEADINGS.includes(foldName(name));

/** The text of a Stores note after the migration, and what changed (see the head). */
export function migrateStoresText(text: string, lang: NoteLang): StoresMigration {
  const out: StoresMigration = { text, added: [], kept: [], sections: [], unconverted: [], regions: [], aliased: [] };
  const edited = editLines(text, lang, (lines, own) => {
    const existing = readStopsLines(lines).rows.map((r) => r.stop);
    const legacy = parseStoresNote(lines.join("\n")).stores.filter((s) => s.inNote && (s.chain || s.market));
    for (const s of legacy) {
      const base = legacyStop(s);
      if (!base?.chainId) {
        out.unconverted.push(s.name);
        continue;
      }
      const stop: Stop = { ...base, chain: (chainOf(base.chainId) ?? chainOf(base.chain))?.name ?? base.chain };
      // Region lines of the beta are not a column of the table: they go to the chain's note (`regions:`), with the notes merged.
      if (stop.id && stop.region && readToken(stop.region) && (!stop.nextRegion || readToken(stop.nextRegion)))
        out.regions.push({
          chainId: base.chainId,
          id: stop.id,
          region: stop.region,
          ...(stop.nextRegion ? { nextRegion: stop.nextRegion } : {}),
        });
      delete stop.region;
      delete stop.nextRegion;
      const same = (e: Stop) => !!stop.id && !!e.id && idKey(e.chainId, e.id) === idKey(stop.chainId, stop.id);
      if (existing.some(same)) {
        out.kept.push(s.name);
        // The section's name may stand in the price book or the choices: it stays a name of the chain as a row without a market number (D15 test 8).
        const named = existing.some((e) => e.chainId === stop.chainId && foldName(e.name) === foldName(stop.name));
        if (!named) {
          const alias: Stop = { ...stop, address: "", use: "auto" };
          delete alias.id;
          out.added.push(alias);
          out.aliased.push(s.name);
          existing.push(alias);
        }
      } else {
        out.added.push(stop);
        existing.push(stop);
      }
      const span = storeSections(lines, fenced(lines)).find((x) => storeId(x.name) === s.id && NAMES(x.name));
      if (!span) continue;
      for (const kind of OWNED) setLine(lines, span.start, kind, undefined);
      const end = sectionEnd(lines, span.start);
      const gone = !lines.slice(span.start + 1, end + 1).some((l) => l.trim());
      if (gone) lines.splice(span.start, end - span.start + 1);
      out.sections.push({ name: s.name, gone });
    }
    const counts = {
      added: out.added.length,
      filled: 0,
      removed: 0,
      pruned: 0,
      prunedFailed: [],
      outside: 0,
      dropped: 0,
      ignored: 0,
      failed: [],
    };
    applyStopsMerge(
      lines,
      { rows: out.added.map((stop) => ({ stop, changed: false, outside: false })), removed: [], counts, written: [] },
      own,
    );
    return undefined;
  });
  out.text = edited.text;
  return out;
}
