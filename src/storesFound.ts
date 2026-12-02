// What "Find stores" writes into the Stores note (issue #238, ADR 0012 "Markets"): a store section with `- Chain:`, `- Market: <id> · <label>`,
// `- Region:` (Penny, with `- Next region:` when the chain moves the market next week) and the `- Prices:` link, and the correction of a Penny
// region from the market list. Only these lines are written; the texts come from a retailer's page, so each is made one line first and defused
// last (cell text), and a line that would not be read back as the plugin's own line is not written. Pure, no Obsidian. Used by src/storesEdit.ts.
// Tested in tests/storesFound.test.ts.

import { chainOf } from "./chains";
import { oneLine } from "./lineEscape";
import type { NoteLang } from "./noteFormat";
import { insertBlock, type EditReason } from "./noteEdit";
import { FOLDER_NAMES } from "./priceCatalogCells";
import { catalogBaseName, catalogLink, catalogNames, marketId, namedStore } from "./priceCatalogNames";
import { foldName } from "./shopPrices";
import { cleanStoreName } from "./shopping";
import { LABELS, PRICE_HEADINGS, STOPS_HEADINGS, cellText, readLabel, storeHeading } from "./storesCells";
import { CHAIN_SLUG, setChain, setLine, type OwnedKind } from "./storesChain";
import { fenced, parseStoresNote, storeId, storeSections } from "./storesNote";

/** The market a store is added with: the chain's id and label, and the Penny regions. */
export interface FoundMarket {
  id: string;
  label: string;
  region?: string;
  nextRegion?: string;
}

/** Where a new store goes: before the price book section, else at the end (undefined). */
export function newStoreAt(lines: string[]): number | undefined {
  return storeSections(lines, fenced(lines)).find((s) => PRICE_HEADINGS.includes(foldName(s.name)))?.start;
}

/** The name of the store's prices note as the whole note names it (two stores of one name get the market id appended). */
export function pricesBase(lines: string[], id: string, name: string): string {
  return catalogNames(parseStoresNote(lines.join("\n")).stores.map(namedStore)).get(id) ?? catalogBaseName(name);
}

/** The line `- <label>: <value>` of an owned kind when it reads back as that kind, else undefined. */
function ownedLine(kind: OwnedKind, value: string, lang: NoteLang): string | undefined {
  if (kind === "place" || kind === "distance") return undefined;
  const line = `- ${LABELS[lang][kind]}: ${value}`;
  return readLabel(line)?.kind === kind ? line : undefined;
}

/** The market line, the label made one line and cut first, defused last. */
const marketLine = (m: FoundMarket, lang: NoteLang): string | undefined =>
  marketId(m.id) === m.id
    ? ownedLine("market", `${m.id} · ${cellText(oneLine(m.label).slice(0, 160))}`, lang)
    : undefined;

/**
 * Adds a store section for a chain (and market). Nothing is written when the name is taken (`clash`), when the market is already in a
 * store of the note (`clash`), or when a line would not read back (`noop`). A chain without markets (`market` undefined) adds the chain
 * alone.
 */
export function addFoundStore(
  lines: string[],
  e: { name: string; chain: string; market?: FoundMarket },
  lang: NoteLang,
): EditReason | undefined {
  const { clean: name, heading } = storeHeading(cellText(oneLine(e.name)));
  if (!name || [...PRICE_HEADINGS, ...STOPS_HEADINGS].includes(foldName(name)) || !CHAIN_SLUG.test(e.chain))
    return "noop";
  const id = storeId(name);
  const stores = parseStoresNote(lines.join("\n")).stores;
  if (stores.some((s) => s.id === id)) return "clash";
  if (e.market && stores.some((s) => chainOf(s.chain)?.id === e.chain && marketId(s.market) === e.market?.id))
    return "clash";
  const market = e.market ? marketLine(e.market, lang) : undefined;
  const region = e.market?.region ? ownedLine("region", e.market.region, lang) : undefined;
  const next = e.market?.nextRegion ? ownedLine("nextRegion", e.market.nextRegion, lang) : undefined;
  if (e.market && (!market || (e.market.region && !region) || (e.market.nextRegion && !next))) return "noop";
  const start = insertBlock(lines, [`## ${heading}`], newStoreAt(lines));
  setChain(lines, start, e.chain, pricesBase(lines, id, name), lang);
  if (market) setLine(lines, start, "market", market);
  if (region) setLine(lines, start, "region", region);
  if (next) setLine(lines, start, "nextRegion", next);
  // The market line can change the note's name when two stores share a name: the link is written last, from the whole note.
  setLine(
    lines,
    start,
    "prices",
    `- ${LABELS[lang].prices}: ${catalogLink(pricesBase(lines, id, name), FOLDER_NAMES[lang])}`,
  );
  return undefined;
}

/**
 * Sets the region and the next region of the store that has market `id` (the market list's answer for it); a next region that is not given
 * removes that line. `notFound` when no store of that name has that market any more.
 */
export function setMarketRegion(
  lines: string[],
  e: { name: string; id: string; region: string; nextRegion?: string },
  lang: NoteLang,
): EditReason | undefined {
  const id = storeId(cleanStoreName(e.name));
  const store = parseStoresNote(lines.join("\n")).stores.find((s) => s.id === id);
  const span = storeSections(lines, fenced(lines)).find(
    (s) => storeId(s.name) === id && !PRICE_HEADINGS.includes(foldName(s.name)),
  );
  if (!store || !span || marketId(store.market) !== e.id) return "notFound";
  const region = ownedLine("region", e.region, lang);
  const next = e.nextRegion ? ownedLine("nextRegion", e.nextRegion, lang) : undefined;
  if (!region || (e.nextRegion && !next)) return "noop";
  setLine(lines, span.start, "region", region);
  setLine(lines, span.start, "nextRegion", next);
  return undefined;
}
