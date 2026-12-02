// Shared helpers of the tests of src/fetchMerge.ts (tests/fetchMerge.test.ts, tests/fetchMergePreview.test.ts): self-written products, a run
// of one store, and reading and writing a note.
import { chainOf } from "../src/chains";
import type { ChainOutcome, FetchedProduct } from "../src/chains/types";
import { mergeRun, type ChainRun } from "../src/fetchMerge";
import { parseCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";

export const aldi = chainOf("aldi-nord")!;
export const TODAY = "2026-12-02";
export const WEEK = { from: "2026-11-30", until: "2026-12-05" };

export const offer = (id: string, price: number | undefined, over: Partial<FetchedProduct> = {}): FetchedProduct => ({
  id,
  title: `Produkt ${id}`,
  price,
  sizeText: "500-g-Packung",
  kind: "offer",
  from: "2026-11-30",
  until: "2026-12-05",
  ...over,
});
export const regular = (id: string, price: number, page: string): FetchedProduct => ({
  id,
  title: `Zwiebeln ${id}`,
  price,
  sizeText: "1-kg-Netz",
  kind: "regular",
  page,
});
export const outcome = (over: Partial<ChainOutcome>): ChainOutcome => ({
  status: "ok",
  products: [],
  urls: [],
  ...over,
});
export const many = (n: number) => Array.from({ length: n }, (_, i) => offer(`o${i}`, 1 + i / 100));
export const run = (over: Partial<ChainRun>): ChainRun => ({
  chain: aldi,
  market: null,
  today: TODAY,
  stamp: `${TODAY}T14:05`,
  wanted: [],
  ...over,
});
export const read = (text: string) => {
  const r = parseCatalog(text);
  if (!r.ok) throw new Error(`unreadable: ${r.problem}`);
  return r.catalog;
};
export const write = (before: string, r: ChainRun) => {
  const m = mergeRun(before, r);
  return { m, text: formatCatalog(m.catalog, "Aldi", "en") };
};
