import { describe, expect, it } from "vitest";
import { chainOf } from "../src/chains";
import type { ChainOutcome, FetchedProduct } from "../src/chains/types";
import { currentCatalog, mergeRun, worthWriting, type ChainRun } from "../src/fetchMerge";
import { entryText } from "../src/fetchStatus";
import { parseCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";

const lidl = chainOf("lidl")!;
const MARKET = { chain: "lidl" as const, id: "DE90001", label: "Lidl, Weg 1, 12345 Musterstadt", region: "901" };
const WEEK = { from: "2026-11-30", until: "2026-12-05" };
const SLUG = "aktionsprospekt-30-11-2026-05-12-2026-reg901";

const offer = (i: number): FetchedProduct => ({
  id: `l-${i}`,
  title: `Beispiel ${i}`,
  price: 1 + i / 100,
  sizeText: "Je 500 g",
  unitPriceText: "2,00 EUR/kg",
  kind: "offer",
  from: WEEK.from,
  until: WEEK.until,
});
const run = (offers: ChainOutcome, today = "2026-12-02"): ChainRun => ({
  chain: lidl,
  market: MARKET,
  today,
  stamp: `${today}T10:00`,
  wanted: [],
  offers,
});
const read = (text: string) => {
  const r = parseCatalog(text);
  if (!r.ok) throw new Error(r.problem);
  return r.catalog;
};
const write = (before: string, r: ChainRun) => formatCatalog(mergeRun(before, r).catalog, "Lidl", "en");
const fetched = (): ChainOutcome => ({
  status: "ok",
  products: Array.from({ length: 8 }, (_, i) => offer(i)),
  urls: ["https://endpoints.leaflets.schwarz/v4/overview?client_locale=lidl%2Fde-DE"],
  week: WEEK,
  docId: SLUG,
  dropped: 122,
});

describe("Lidl in the prices note", () => {
  it("remembers the document that was read ('tried') also when its rows were not accepted, and keeps it over a later run", () => {
    const tried = `${SLUG}@lidl@1`;
    const ok = write("", run({ ...fetched(), tried }));
    expect(read(ok).header.tried).toBe(tried);
    // fewer than 30 % of the last count: the run is `changed`, no rows are written, the document is remembered
    const few: ChainOutcome = { ...fetched(), products: [offer(1), offer(2)], tried };
    const cut = write(ok, run(few, "2026-12-03"));
    expect(read(cut).header).toMatchObject({ tried, attempt: { result: "changed" } });
    expect(read(cut).offers).toHaveLength(8);
    // a read that gave nothing at all, on a note without the document
    const none: ChainOutcome = { status: "changed", products: [], urls: [], note: "Lidl: no offer", tried };
    const first = write("", run(none));
    expect(read(first).header.tried).toBe(tried);
    expect(read(first).header.flyer).toBeUndefined();
    // a later run that did not read a document (a refusal) keeps it
    const refused: ChainOutcome = { status: "blocked", products: [], urls: [] };
    expect(read(write(first, run(refused, "2026-12-03"))).header.tried).toBe(tried);
  });

  it("remembers the flyer's id and the count of dropped rows in the header, and reads them back", () => {
    const text = write("", run(fetched()));
    expect(text).toContain(`flyer: ${SLUG}`);
    expect(text).toContain("dropped: 122");
    const c = read(text);
    expect(c.header).toMatchObject({
      chain: "lidl",
      market: "DE90001",
      region: "901",
      flyer: SLUG,
      dropped: 122,
      week: WEEK,
    });
    expect(c.offers).toHaveLength(8);
  });

  it("keeps the stored offers and moves the fetch time when the flyer is the one the note holds", () => {
    const before = write("", run(fetched()));
    const same: ChainOutcome = {
      status: "ok",
      products: [],
      urls: ["https://endpoints.leaflets.schwarz/v4/overview?client_locale=lidl%2Fde-DE"],
      week: WEEK,
      docId: SLUG,
      same: true,
    };
    expect(worthWriting({ offers: same })).toBe(true);
    const merged = mergeRun(before, run(same, "2026-12-03"));
    const after = read(formatCatalog(merged.catalog, "Lidl", "en"));
    expect(after.offers).toHaveLength(8);
    expect(after.header).toMatchObject({
      flyer: SLUG,
      dropped: 122,
      fetched: "2026-12-03T10:00",
      attempt: { day: "2026-12-03", result: "ok" },
    });
    expect(after.header.sources).toEqual(read(before).header.sources);
    expect(merged.entry).toMatchObject({ offers: 0 });
    expect(entryText(merged.entry, "en")).toBe("Lidl: nothing new ✓");
  });

  it("a new flyer replaces the offers and the id", () => {
    const before = write("", run(fetched()));
    const next = {
      ...fetched(),
      docId: "aktionsprospekt-07-12-2026-12-12-2026-reg105",
      dropped: 5,
      week: { from: "2026-12-07", until: "2026-12-12" },
    };
    const after = read(write(before, run(next, "2026-12-08")));
    expect(after.header).toMatchObject({ flyer: "aktionsprospekt-07-12-2026-12-12-2026-reg105", dropped: 5 });
  });

  it("a refusal keeps the id and the stored offers", () => {
    const before = write("", run(fetched()));
    const after = read(write(before, run({ status: "blocked", products: [], urls: [] }, "2026-12-03")));
    expect(after.header).toMatchObject({ flyer: SLUG, attempt: { result: "blocked" } });
    expect(after.offers).toHaveLength(8);
  });

  it("another region starts the note anew, without the old flyer's id", () => {
    const before = write("", run(fetched()));
    const cur = currentCatalog(before, lidl, { ...MARKET, region: "902" });
    expect(cur?.header.flyer).toBeUndefined();
    expect(cur?.offers).toEqual([]);
  });

  it("an unchanged flyer with no stored offers writes nothing new for the offers", () => {
    const same: ChainOutcome = { status: "ok", products: [], urls: [], week: WEEK, docId: SLUG, same: true };
    const c = read(write("", run(same)));
    expect(c.offers).toEqual([]);
  });

  it("the run's line says how many rows were not taken over", () => {
    expect(entryText(mergeRun("", run(fetched())).entry, "en")).toBe("Lidl: 8 offers, 122 rows not taken over ✓");
    expect(entryText(mergeRun("", run(fetched())).entry, "de")).toContain("122 Zeilen nicht übernommen");
  });

  it("does not take a header with a flyer id that is no slug", () => {
    const text = write("", run(fetched())).replace(`flyer: ${SLUG}`, "flyer: ../../x");
    expect(parseCatalog(text).ok).toBe(false);
  });

  it("says so when the market has no offer region and the national flyer was read (D5)", () => {
    const noRegion = { ...MARKET, region: undefined };
    const merged = mergeRun("", { ...run(fetched()), market: noRegion });
    expect(entryText(merged.entry, "en")).toContain("Lidl region unknown, national flyer");
    expect(entryText(merged.entry, "de")).toContain("Lidl-Region unbekannt, nationaler Prospekt");
    expect(entryText(mergeRun("", run(fetched())).entry, "en")).not.toContain("region unknown");
  });

  it("the first run writes the regions a store search found for the chain's other stores into the note it creates; the run's market and an entry the note holds win (#402)", () => {
    const found = [
      { id: "DE90002", region: "902", nextRegion: "903" },
      { id: "DE90001", region: "999" },
    ];
    const first = write("", { ...run(fetched()), found });
    expect(read(first).header.regions).toEqual([
      { id: "DE90002", region: "902", nextRegion: "903" },
      { id: "DE90001", region: "901" },
    ]);
    const later = write(first, { ...run(fetched(), "2026-12-03"), found: [{ id: "DE90002", region: "777" }] });
    expect(read(later).header.regions).toContainEqual({ id: "DE90002", region: "902", nextRegion: "903" });
  });

  it("a full note keeps every entry it holds: stores a search found are taken only into free places (#402)", () => {
    const full = Array.from({ length: 40 }, (_, i) => ({
      id: `DE9${String(i).padStart(4, "0")}`,
      region: String(100 + i),
    }));
    const held = mergeRun("", {
      ...run(fetched()),
      market: { ...MARKET, id: full[0].id, region: "100" },
      found: full.slice(1),
    }).catalog;
    expect(held.header.regions).toHaveLength(40);
    const later = write(formatCatalog(held, "Lidl", "en"), {
      ...run(fetched(), "2026-12-03"),
      market: { ...MARKET, id: full[0].id, region: "100" },
      found: [{ id: "DE99998", region: "998" }],
    });
    const regions = read(later).header.regions ?? [];
    expect(regions).toHaveLength(40);
    expect(regions.map((r) => r.id)).toEqual(expect.arrayContaining(full.map((e) => e.id)));
    expect(regions.some((r) => r.id === "DE99998")).toBe(false);
  });
});
