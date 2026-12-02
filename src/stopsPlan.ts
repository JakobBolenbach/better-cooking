// The stops the planner sees (issue #322, ADR 0012 D4 and D15): the valid rows of the stops table and, until the migration ran, the store
// sections that have a `- Chain:` or `- Market:` line, read as stops of kind (a) or (b). Nothing is written: this is only a reading, so the
// plan works before and after the migration. A legacy section gives the chain, the store's name (the section's heading), the market id
// when it fits its chain (kind (b); the label after the dot becomes the address) and Use as D15 says (`yes` with a valid id, `auto`
// without). The same store is listed once: by id (a stop of the table wins over a legacy section), and a legacy section with no id is dropped
// when the table has a row of the same chain and name without id. Pure, no Obsidian. Tested in tests/stopsPlan.test.ts.

import { marketId } from "./priceCatalogNames";
import { cleanText } from "./chains/common";
import { foldName } from "./shopPrices";
import { chainIdOf, idKey, idValid, readStopsLines, type InvalidStopRow, type Stop } from "./stops";
import { linesOf } from "./noteSections";
import { parseStoresNote, type StoreInfo } from "./storesNote";

export interface PlanStop {
  stop: Stop;
  /** `table`: a row of the stops table; `legacy`: a store section with a chain or market line. */
  source: "table" | "legacy";
}

export interface PlanStops {
  stops: PlanStop[];
  /** Rows of the stops table that are invalid, reported and not used. */
  invalid: InvalidStopRow[];
}

/** The stop a legacy store section stands for; undefined for a section with neither chain nor market line. */
export function legacyStop(s: StoreInfo): Stop | undefined {
  if (!s.chain && !s.market) return undefined;
  const chain = cleanText(s.chain ?? "", 40);
  const chainId = chainIdOf(chain);
  const id = marketId(s.market);
  const valid = id !== undefined && idValid(id, chainId);
  const label = s.market?.includes("·") ? s.market.slice(s.market.indexOf("·") + 1) : "";
  return {
    chain,
    ...(chainId ? { chainId } : {}),
    name: cleanText(s.name, 80),
    address: cleanText(label, 160),
    ...(valid ? { id } : {}),
    use: valid ? "yes" : "auto",
    ...(s.region ? { region: s.region } : {}),
    ...(s.nextRegion ? { nextRegion: s.nextRegion } : {}),
  };
}

const nameKey = (s: Stop): string => `${s.chainId ?? ""}|${foldName(s.name)}`;

/** The stops of a Stores note as the planner reads them: the table's valid rows, then the legacy sections, each store once. */
export function planStops(text: string): PlanStops {
  const read = readStopsLines(linesOf(text));
  const stops: PlanStop[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  const take = (stop: Stop, source: PlanStop["source"], dropNameless: boolean): void => {
    const key = stop.id ? idKey(stop.chainId, stop.id) : undefined;
    if (key && ids.has(key)) return;
    if (!key && dropNameless && names.has(nameKey(stop))) return;
    if (key) ids.add(key);
    else names.add(nameKey(stop));
    stops.push({ stop, source });
  };
  for (const r of read.rows) take(r.stop, "table", false);
  for (const s of parseStoresNote(text).stores) {
    const stop = s.inNote ? legacyStop(s) : undefined;
    if (stop) take(stop, "legacy", true);
  }
  return { stops, invalid: read.invalid };
}
