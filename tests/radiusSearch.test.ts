// The pure part of the radius search (#325, ADR 0012 D5): what lies in the radius, the town index, the Kaufland candidates, the Globus pre-filter,
// the Aldi Nord rule with coordinates, and the report per chain.
import { describe, expect, it } from "vitest";
import { sitemap } from "./chains/kauflandFixtures";
import { parseSitemap } from "../src/chains/kauflandMarkets";
import { FetchFailure, PageChanged, type Market } from "../src/chains/types";
import {
  MAX_PER_CHAIN,
  NOT_SEARCHABLE,
  addressOf,
  buildOutcome,
  centroids,
  failReason,
  foundStop,
  globusPrefilter,
  inRadius,
  type ChainRead,
} from "../src/radiusSearch";
import { kauflandCandidates, lidlTownSlugs, MAX_KAUFLAND_FILES, townIndex } from "../src/radiusTowns";
import { HOME } from "./radiusFixtures";
import { mergeStops } from "../src/stopsMerge";
import type { StopRow } from "../src/stops";

const at = (id: string, lat: number | undefined, lon: number | undefined, extra: Partial<Market> = {}): Market => ({
  chain: "penny",
  id,
  label: id,
  ...(lat !== undefined ? { lat, lon } : {}),
  ...extra,
});
/** A point `km` north of HOME (a degree of latitude is 111.2 km). */
const north = (km: number) => ({ lat: HOME.lat + km / 111.19, lon: HOME.lng });

describe("inRadius", () => {
  it("keeps the markets within the radius, nearest first, and leaves out those without coordinates", () => {
    const list = [
      at("far", north(20).lat, 6.96),
      at("near", north(2).lat, 6.96),
      at("none", undefined, undefined),
      at("edge", north(14.9).lat, 6.96),
    ];
    const hits = inRadius(list, HOME, 15);
    expect(hits.map((h) => h.market.id)).toEqual(["near", "edge"]);
    expect(hits[0].km).toBeCloseTo(2, 1);
  });
  it("the radius edge is inclusive and a larger radius takes more", () => {
    const m = [at("a", north(15).lat, 6.96)];
    expect(inRadius(m, HOME, 15.1)).toHaveLength(1);
    expect(inRadius(m, HOME, 14.9)).toHaveLength(0);
  });
});

describe("townIndex", () => {
  it("lists the towns of stores with coordinates inside the reach, nearest first, each town once", () => {
    const idx = townIndex(
      [
        [at("1", north(3).lat, 6.96, { town: "Köln" }), at("2", north(1).lat, 6.96, { town: "Köln-Ostheim" })],
        [
          at("3", north(9).lat, 6.96, { town: "Bergisch Gladbach" }),
          at("4", north(60).lat, 6.96, { town: "Weit weg" }),
          at("5", undefined, undefined, { town: "Ohne" }),
          at("6", north(2).lat, 6.96, {}),
        ],
      ],
      HOME,
      20,
    );
    expect(idx.map((t) => t.town)).toEqual(["Köln-Ostheim", "Bergisch Gladbach"]);
    expect(idx[0].km).toBeCloseTo(1, 1);
  });
});

describe("kauflandCandidates", () => {
  const stores = parseSitemap(
    sitemap([
      "koeln-ehrenfeld-9101",
      "koeln-mitte-9105",
      "bergisch-gladbach-9102",
      "leverkusen-9104",
      "hamburg-altona-9103",
    ]),
  );
  it("takes the stores of the index towns, the nearest town first, each once", () => {
    const got = kauflandCandidates(stores, [
      { town: "Bergisch Gladbach", km: 5 },
      { town: "Köln", km: 9 },
      { town: "Köln", km: 12 },
    ]);
    expect(got.map((s) => s.id)).toEqual(["DE9102", "DE9101", "DE9105"]);
  });
  it("finds no store for a town the sitemap has no store in, and cuts at the cap", () => {
    expect(kauflandCandidates(stores, [{ town: "Wuppertal", km: 1 }])).toEqual([]);
    const many = parseSitemap(sitemap(Array.from({ length: 60 }, (_, i) => `berlin-b${i}-${2000 + i}`)));
    expect(kauflandCandidates(many, [{ town: "Berlin", km: 1 }], 40)).toHaveLength(MAX_KAUFLAND_FILES);
    expect(kauflandCandidates(many, [{ town: "Berlin", km: 1 }], 5)).toHaveLength(5);
  });
});

describe("globusPrefilter and centroids", () => {
  const c = centroids([
    [
      at("1", 50.94, 6.96, { zip: "50667" }),
      at("2", 50.95, 6.97, { zip: "50667" }),
      at("3", 53.55, 10.0, { zip: "20095" }),
      at("4", 50.99, 7.13, { zip: "51465" }),
    ],
  ]);
  const g = (id: string, zip?: string): Market => ({ chain: "globus", id, label: id, ...(zip ? { zip } : {}) });
  it("keeps the stores whose postcode centroid lies within radius + margin, nearest first", () => {
    const { near, unplaced } = globusPrefilter(
      [g("hh", "20097"), g("k1", "51465"), g("k0", "50667"), g("x", "99999"), g("y")],
      HOME,
      5,
      c,
    );
    expect(near.map((m) => m.id)).toEqual(["k0", "k1"]);
    // 20097 is placed by its prefix (200, Hamburg: too far); 99999 and the store without a postcode cannot be placed.
    expect(unplaced).toBe(2);
  });
  it("uses the prefix centroid with the wider margin when the postcode has none", () => {
    const withPrefix = centroids([[at("1", 50.94, 6.96, { zip: "50667" })]]);
    expect(globusPrefilter([g("p", "50699")], HOME, 5, withPrefix).near).toHaveLength(1);
    expect(globusPrefilter([g("q", "50699")], { lat: 53.55, lng: 10 }, 5, withPrefix).near).toHaveLength(0);
  });
  it("the margin of a known postcode is the one of the ADR", () => {
    const far = centroids([[at("1", north(19).lat, 6.96, { zip: "50667" })]]);
    expect(globusPrefilter([g("a", "50667")], HOME, 10, far).near).toHaveLength(1);
    expect(globusPrefilter([g("a", "50667")], HOME, 8, far).near).toHaveLength(0);
  });
});

describe("foundStop and addressOf", () => {
  it("names a store with its town when the chain's name lacks it and writes street, postcode and town as the address", () => {
    const m = at("DE1", 50.94, 6.96, { name: "ALDI Nord", street: "Weg 1", zip: "50667", town: "Köln" }) as Market & {
      lat: number;
      lon: number;
    };
    expect(foundStop(m, "Aldi Nord")).toEqual({
      chain: "Aldi Nord",
      name: "ALDI Nord Köln",
      address: "Weg 1, 50667 Köln",
      lat: 50.94,
      lng: 6.96,
      id: "DE1",
    });
    expect(foundStop({ ...m, region: "901", nextRegion: "902" }, "Lidl")).toMatchObject({
      region: "901",
      nextRegion: "902",
    });
    expect(foundStop(m, "Lidl")).not.toHaveProperty("region");
    expect(foundStop({ ...m, name: "Kaufland Köln-Ehrenfeld" }, "Kaufland").name).toBe("Kaufland Köln-Ehrenfeld");
    expect(foundStop({ ...m, name: undefined, town: undefined }, "Penny").name).toBe("Penny");
    expect(addressOf({ zip: "50667" })).toBe("50667");
    expect(addressOf({})).toBe("");
  });
});

describe("failReason", () => {
  it("maps failures to reasons", () => {
    expect(failReason(new PageChanged("x"))).toBe("changed");
    expect(failReason(new FetchFailure("tooLarge", "x"))).toBe("changed");
    expect(failReason(new FetchFailure("refused", "x"))).toBe("error");
    expect(failReason(new FetchFailure("blocked", "x"))).toBe("blocked");
    expect(failReason(new FetchFailure("server", "x"))).toBe("server");
    expect(failReason(new FetchFailure("offline", "x"))).toBe("offline");
    expect(failReason(new FetchFailure("timeout", "x"))).toBe("timeout");
    expect(failReason(new FetchFailure("cancelled", "x"))).toBe("cancelled");
    expect(failReason(new Error("bug"))).toBe("error");
  });
});

describe("buildOutcome", () => {
  const penny = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      at(`${100000 + i}`, north(1 + i * 0.3).lat, 6.96, { town: "Köln", name: `Penny ${i}` }),
    );
  const reads = (entries: [string, ChainRead][]) => new Map(entries);
  const ticked = ["aldi-nord", "aldi-sued", "penny", "kaufland", "globus", "fristo"] as const;

  it("reports found, none, failed and the chains that are not searched, in the order of the chain list", () => {
    const out = buildOutcome(
      HOME,
      15,
      ticked,
      reads([
        [
          "penny",
          { markets: [...penny(3), at("p9", north(40).lat, 6.96, { town: "Fern" }), at("p10", undefined, undefined)] },
        ],
        ["aldi-nord", { markets: [at("DE1", north(40).lat, 6.96)] }],
        ["kaufland", { markets: [], error: "blocked" }],
        ["fristo", { markets: [] }],
      ]),
    );
    expect(out.reports.map((r) => [r.id, r.status])).toEqual([
      ["aldi-nord", "none"],
      ["penny", "found"],
      ["kaufland", "failed"],
      ["fristo", "none"],
      ...NOT_SEARCHABLE.map((n) => [n.id, "notSearchable"]),
    ]);
    const penny1 = out.reports.find((r) => r.id === "penny")!;
    expect(penny1).toMatchObject({ inRadius: 3, kept: 3, noCoordinates: 1 });
    expect(out.reports.find((r) => r.id === "kaufland")).toMatchObject({ reason: "blocked", kept: 0 });
    expect(out.failed).toEqual(["kaufland"]);
    expect(out.searched).toEqual(["aldi-nord", "penny", "fristo"]);
    expect(out.found).toHaveLength(3);
  });
  it("keeps at most ten per chain, nearest first, and says how many were inside", () => {
    const out = buildOutcome(HOME, 15, ["penny"], reads([["penny", { markets: penny(25) }]]));
    const r = out.reports[0];
    expect(r).toMatchObject({ status: "found", inRadius: 25, kept: MAX_PER_CHAIN });
    expect(out.found.map((f) => f.id)).toEqual(Array.from({ length: 10 }, (_, i) => `${100000 + i}`));
  });
  it("names each chain that is not searched with its one-line reason", () => {
    const out = buildOutcome(HOME, 15, [], reads([]));
    expect(out.reports.map((r) => [r.name, r.why])).toEqual([
      ["Netto", "bot"],
      ["dm", "noPrices"],
      ["Rossmann", "bot"],
    ]);
  });
  it("Aldi Nord with coordinates: a store in the radius is offered whatever its postcode says (a search without coordinates and its postcode table do not exist in this service, so the boundary case of ADR D5 comes with it)", () => {
    const out = buildOutcome(
      HOME,
      20,
      ["aldi-nord"],
      reads([["aldi-nord", { markets: [at("DE1", north(12).lat, 6.96, { zip: "47000" })] }]]),
    );
    expect(out.reports[0]).toMatchObject({ id: "aldi-nord", status: "found", kept: 1 });
  });
  it("Aldi Nord without a store in the radius says 'Aldi Süd is here' only when Aldi Süd stops were found", () => {
    const nord = ["aldi-nord", { markets: [at("DE1", north(40).lat, 6.96)] }] as [string, ChainRead];
    const withSued = buildOutcome(
      HOME,
      15,
      ["aldi-nord", "aldi-sued"],
      reads([nord, ["aldi-sued", { markets: [at("osm:node/1", north(2).lat, 6.96)] }]]),
    );
    expect(withSued.reports.find((r) => r.id === "aldi-nord")!.hints).toEqual(["suedHere"]);
    const noSued = buildOutcome(HOME, 15, ["aldi-nord", "aldi-sued"], reads([nord, ["aldi-sued", { markets: [] }]]));
    expect(noSued.reports.find((r) => r.id === "aldi-nord")!.hints).toEqual([]);
    // Aldi Süd comes from OpenStreetMap, best effort: its `none` is "none found", it keeps the chain a candidate and removes no row.
    expect(noSued.reports.find((r) => r.id === "aldi-sued")).toMatchObject({
      status: "none",
      incomplete: true,
      hints: ["bestEffort"],
    });
    expect(noSued.searched).not.toContain("aldi-sued");
    expect(withSued.reports.find((r) => r.id === "aldi-sued")).toMatchObject({ status: "found", incomplete: true });
    const failedSued = buildOutcome(
      HOME,
      15,
      ["aldi-nord", "aldi-sued"],
      reads([nord, ["aldi-sued", { markets: [], error: "timeout" }]]),
    );
    expect(failedSued.reports.find((r) => r.id === "aldi-nord")!.hints).toEqual([]);
    expect(failedSued.reports.find((r) => r.id === "aldi-sued")).toMatchObject({ status: "failed", reason: "timeout" });
  });
  it("a cut reading is found with its hint but does not count as searched (no row is removed for it)", () => {
    const out = buildOutcome(
      HOME,
      15,
      ["kaufland", "globus"],
      reads([
        ["kaufland", { markets: penny(1), cut: true, hints: ["townsOnly"] }],
        ["globus", { markets: [], hints: ["pinsMissing"], pinsMissing: 2, cut: true }],
      ]),
    );
    expect(out.reports.find((r) => r.id === "kaufland")!.hints).toEqual(["townsOnly", "cut"]);
    expect(out.reports.find((r) => r.id === "globus")).toMatchObject({ status: "none", pinsMissing: 2 });
    expect(out.searched).toEqual([]);
    expect(out.failed).toEqual([]);
  });
  it("marks what may lack stores as incomplete, so that a 'none' of it is not read as 'none there'", () => {
    const out = buildOutcome(
      HOME,
      15,
      ["penny", "kaufland", "lidl", "globus", "fristo"],
      reads([
        ["penny", { markets: [] }],
        ["kaufland", { markets: [], hints: ["townsOnly"] }],
        ["lidl", { markets: [], hints: ["townsOnly", "indexGaps"], cut: true, cutReason: "blocked" }],
        ["globus", { markets: [], hints: ["pinsMissing"], pinsMissing: 3, cut: true }],
        ["fristo", { markets: [], error: "timeout" }],
      ]),
    );
    const flags = Object.fromEntries(out.reports.map((r) => [r.id, r.incomplete]));
    expect(flags).toMatchObject({ penny: false, kaufland: true, lidl: true, globus: true, fristo: false });
    expect(out.reports.find((r) => r.id === "lidl")).toMatchObject({ status: "none", reason: "blocked" });
    // Only a reading that looked at everything it meant to may remove rows: a `none` with `incomplete` and a cut reading may not.
    expect(out.searched).toEqual(["penny"]);
  });
  it("a found Kaufland result through towns only may remove stale rows; a capped one and a none of towns only may not", () => {
    const found = buildOutcome(
      HOME,
      15,
      ["kaufland"],
      reads([["kaufland", { markets: penny(1), hints: ["townsOnly"] }]]),
    );
    expect(found.searched).toEqual(["kaufland"]);
    const capped = buildOutcome(
      HOME,
      15,
      ["kaufland", "lidl"],
      reads([
        ["kaufland", { markets: penny(1), hints: ["townsOnly", "capped"] }],
        ["lidl", { markets: penny(1), hints: ["townsOnly", "capped"] }],
      ]),
    );
    expect(capped.searched).toEqual([]);
  });
  it("a none that is incomplete keeps the rows an earlier search wrote (through the merge)", () => {
    const earlier: StopRow[] = [
      {
        stop: {
          chain: "Kaufland",
          chainId: "kaufland",
          name: "Kaufland Alt",
          address: "Weg 1",
          lat: 50.95,
          lng: 6.97,
          id: "DE9101",
          use: "auto",
        },
        line: "",
      } as unknown as StopRow,
    ];
    const none = buildOutcome(HOME, 15, ["kaufland"], reads([["kaufland", { markets: [], hints: ["townsOnly"] }]]));
    const kept = mergeStops(earlier, {
      found: none.found,
      home: HOME,
      radius: 15,
      searched: none.searched,
      written: ["kaufland|DE9101"],
    });
    expect(kept.counts.removed).toBe(0);
    expect(kept.rows).toHaveLength(1);
    // The same search, complete (a plain list that is searched in full), removes the stale row.
    const full = buildOutcome(HOME, 15, ["penny"], reads([["penny", { markets: [] }]]));
    const pennyRow = { ...earlier[0], stop: { ...earlier[0].stop, chain: "Penny", chainId: "penny" } } as StopRow;
    const gone = mergeStops([pennyRow], {
      found: full.found,
      home: HOME,
      radius: 15,
      searched: full.searched,
      written: ["penny|DE9101"],
    });
    expect(gone.counts.removed).toBe(1);
  });
  it("a chain that was ticked but not read gets no report", () => {
    expect(buildOutcome(HOME, 15, ["penny"], reads([])).reports.filter((r) => r.status !== "notSearchable")).toEqual(
      [],
    );
  });
});

describe("lidlTownSlugs", () => {
  const slugs = ["koeln", "koeln-ostheim", "bergisch-gladbach", "muelheim-an-der-ruhr", "hamburg"];
  const t = (town: string, km = 1) => ({ town, km });
  const slugsOf = (r: ReturnType<typeof lidlTownSlugs>): string[] => r.picked.map((p) => p.slug);
  it("counts pages, not towns: a town with two street pages takes two of the three, the next town the third, and more is true (#618)", () => {
    const pagesOf = (slug: string): number => (slug === "koeln" ? 2 : 1);
    const r = lidlTownSlugs(slugs, [t("Köln"), t("Bergisch Gladbach"), t("Hamburg")], 3, pagesOf);
    expect(r).toEqual({
      picked: [
        { slug: "koeln", pages: 2 },
        { slug: "bergisch-gladbach", pages: 1 },
      ],
      more: true,
    });
    const cut = lidlTownSlugs(slugs, [t("Köln"), t("Hamburg")], 3, () => 5);
    expect(cut).toEqual({ picked: [{ slug: "koeln", pages: 3 }], more: true });
  });
  it("takes the town page of the exact name, folded (umlauts, hyphens), each once, at most the cap, and says when more were left out", () => {
    expect(lidlTownSlugs(slugs, [t("Köln"), t("Bergisch Gladbach"), t("Hamburg")], 2)).toEqual({
      picked: [
        { slug: "koeln", pages: 1 },
        { slug: "bergisch-gladbach", pages: 1 },
      ],
      more: true,
    });
    expect(slugsOf(lidlTownSlugs(slugs, [t("Mülheim an der Ruhr")], 3))).toEqual(["muelheim-an-der-ruhr"]);
  });
  it("a town the list wrote with its district falls back to its head ('Köln-Ostheim' has a page, 'Köln-Porz' gives 'koeln'), never a prefix guess", () => {
    expect(slugsOf(lidlTownSlugs(slugs, [t("Köln-Ostheim")]))).toEqual(["koeln-ostheim"]);
    expect(slugsOf(lidlTownSlugs(slugs, [t("Köln-Porz"), t("Köln")]))).toEqual(["koeln"]);
    expect(slugsOf(lidlTownSlugs(slugs, [t("Berg")]))).toEqual([]);
  });
});
