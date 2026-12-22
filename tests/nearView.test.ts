// What the "Where do you shop?" block shows about the stops and results (#330, ADR 0012 D4 to D7).
import { describe, expect, it } from "vitest";
import {
  canAddAnyway,
  chainStopRow,
  editSays,
  hasChainRow,
  hasOsmStops,
  invalidStopCount,
  lidlRegionHint,
  itemByMapId,
  mapStops,
  mergeLine,
  placeFailedSays,
  reportSays,
  stopGroups,
  toggledUse,
} from "../src/nearView";
import { trIn, type Key } from "../src/i18n";

import type { CatalogHeader } from "../src/priceCatalog";
import type { ChainReport } from "../src/radiusSearch";
import type { MergeResult } from "../src/stopsMerge";

const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const HOME = { lat: 50.94, lng: 6.96 };
const NOTE = [
  "# Stores",
  "",
  "## Branches",
  "",
  `${HEAD}| Penny | Penny Far | Weg 2 | 51.20000, 7.40000 | 2222 | auto |`,
  "| Penny | Penny Near | Weg 1 | 50.95000, 6.97000 | 1111 | yes |",
  "| Aldi Nord | Aldi Nord | | | | yes |",
  "| Lidl | Lidl Off | Weg 3 | 50.96000, 6.90000 | DE90001 | no |",
  "| Aldi Süd | | | 99.0, 99.0 | | auto |",
  "",
  "## Lidl Hamm",
  "- Chain: lidl",
  "- Market: DE90002 · Lidl, Weg 5",
  "",
].join("\n");

describe("stopGroups", () => {
  const groups = stopGroups(NOTE, HOME, 15);
  it("groups by chain in the order of the chain list, others after them", () => {
    expect(groups.map((g) => g.chainId)).toEqual(["aldi-nord", "penny", "lidl"]);
    expect(groups[0].chain).toBe("Aldi Nord");
  });
  it("lists the nearest first, with the straight distance", () => {
    const penny = groups[1].items;
    expect(penny.map((i) => i.name)).toEqual(["Penny Near", "Penny Far"]);
    expect(penny[0].km).toBeGreaterThan(1);
    expect(penny[0].km).toBeLessThan(2);
  });
  it("marks a row outside the radius, only with a place", () => {
    expect(groups[1].items[1].outside).toBe(true);
    expect(groups[1].items[0].outside).toBe(false);
    expect(stopGroups(NOTE, undefined, 15)[1].items[1]).toMatchObject({ outside: false });
    expect(stopGroups(NOTE, undefined, 15)[1].items[1].km).toBeUndefined();
  });
  it("marks a row without coordinates as not on the route and gives it no map id", () => {
    expect(groups[0].items[0]).toMatchObject({ notOnRoute: true, use: "yes" });
    expect(groups[0].items[0].mapId).toBeUndefined();
  });
  it("lists a legacy store section without a way to change Use, and an invalid row not at all", () => {
    const lidl = groups[2].items;
    expect(lidl.map((i) => i.name)).toEqual(["Lidl Off", "Lidl Hamm"]);
    expect(lidl[1].row).toBeUndefined();
    expect(lidl[0].row).toBeDefined();
    expect(invalidStopCount(NOTE)).toBe(1);
  });
  it("gives a row what finds it again in the note", () => {
    expect(groups[1].items[0].row).toEqual({
      raw: "| Penny | Penny Near | Weg 1 | 50.95000, 6.97000 | 1111 | yes |",
      nth: 0,
    });
  });
  it("is empty for a note without stops", () => {
    expect(stopGroups("# Stores\n", HOME, 15)).toEqual([]);
  });
});

describe("map and route", () => {
  const groups = stopGroups(NOTE, HOME, 15);
  it("gives the map the stops with a position; used means not `no`", () => {
    const stops = mapStops(groups);
    expect(stops.map((s) => [s.name, s.used])).toEqual([
      ["Penny Near", true],
      ["Penny Far", true],
      ["Lidl Off", false],
    ]);
  });
  it("finds the item of a map id and toggles between yes and no", () => {
    expect(itemByMapId(groups, "penny|1111")?.name).toBe("Penny Near");
    expect(toggledUse("yes")).toBe("no");
    expect(toggledUse("auto")).toBe("no");
    expect(toggledUse("no")).toBe("yes");
  });
});

describe("chain without a store", () => {
  it("knows whether the chain is in the list as a row without position", () => {
    const groups = stopGroups(NOTE, HOME, 15);
    expect(hasChainRow(groups, "aldi-nord")).toBe(true);
    expect(hasChainRow(groups, "penny")).toBe(false);
    expect(hasChainRow(groups, "kaufland")).toBe(false);
  });
  it("says nothing was added when only a legacy section with a market is there (the tap would add a row)", () => {
    const note = "## Penny Hamm\n- Chain: penny\n- Market: 1234\n";
    const groups = stopGroups(note, HOME, 15);
    expect(groups[0].items).toHaveLength(1);
    expect(hasChainRow(groups, "penny")).toBe(false);
    expect(chainStopRow(groups, "penny")).toBeUndefined();
  });
  it("says nothing was added for a row without position that is set to no", () => {
    const note = `## Branches\n\n${HEAD}| Penny | | | | | no |`;
    expect(hasChainRow(stopGroups(note, HOME, 15), "penny")).toBe(false);
  });
});

const report = (r: Partial<ChainReport>): ChainReport => ({
  id: "penny",
  name: "Penny",
  status: "found",
  inRadius: 3,
  kept: 3,
  hints: [],
  noCoordinates: 0,
  incomplete: false,
  ...r,
});

describe("placeFailedSays", () => {
  it("makes a sentence of the place lookup line and the reason, in German and English", () => {
    const de = (k: Key, v?: Record<string, string | number>) => trIn("de", k, v);
    const en = (k: Key, v?: Record<string, string | number>) => trIn("en", k, v);
    expect(placeFailedSays(de, "nearPlaceFailed", "server")).toBe(
      "Die Ortssuche (Photon) ist gerade nicht erreichbar: Der Dienst ist gestört oder überlastet.",
    );
    expect(placeFailedSays(en, "nearPlaceFailed", "server")).toBe(
      "The place lookup (Photon) cannot be reached right now: The service is down or overloaded.",
    );
    expect(placeFailedSays(de, "nearPlaceFailed", "offline")).toBe(
      "Die Ortssuche (Photon) ist gerade nicht erreichbar: Keine Verbindung.",
    );
  });
});

describe("reportSays", () => {
  it("says found N, and how many were kept when there are more", () => {
    expect(reportSays(report({})).headline).toEqual({ key: "nearFound", vars: { n: 3 } });
    expect(reportSays(report({ inRadius: 14, kept: 10 })).headline).toEqual({
      key: "nearFoundCut",
      vars: { n: 14, kept: 10 },
    });
  });
  it("says none in the radius, and not-complete when the search was", () => {
    expect(reportSays(report({ status: "none", inRadius: 0, kept: 0 })).headline.key).toBe("nearNone");
    expect(reportSays(report({ status: "none", inRadius: 0, kept: 0, incomplete: true })).headline.key).toBe(
      "nearNoneIncomplete",
    );
  });
  it("gives Aldi Nord the region reason: Süd is here, or only none in the radius", () => {
    const nord = { id: "aldi-nord", name: "Aldi Nord", status: "none", inRadius: 0, kept: 0 } as const;
    expect(reportSays(report({ ...nord, hints: ["suedHere"] })).headline.key).toBe("nearNordSued");
    expect(reportSays(report(nord)).headline.key).toBe("nearNordNone");
  });
  it("says failed with the reason as a note", () => {
    const s = reportSays(report({ status: "failed", reason: "blocked", inRadius: 0, kept: 0 }));
    expect(s.headline.key).toBe("nearFailed");
    expect(s.notes[0].key).toBe("nearFailBlocked");
  });
  it("says a busy service as such, with the ways out for Aldi Süd only (issue #612)", () => {
    const failed = { status: "failed", reason: "server", inRadius: 0, kept: 0 } as const;
    const penny = reportSays(report(failed));
    expect(penny.notes.map((n) => n.key)).toEqual(["nearFailServer"]);
    expect(trIn("de", "nearFailServer")).toBe("Der Dienst ist gestört oder überlastet.");
    expect(trIn("en", "nearFailServer")).toBe("The service is down or overloaded.");
    const sued = reportSays(report({ ...failed, id: "aldi-sued", name: "Aldi Süd" }));
    expect(sued.notes.map((n) => n.key)).toEqual(["nearFailServer", "nearFailServerOsm"]);
    expect(trIn("en", "nearFailServerOsm")).toBe(
      'OpenStreetMap is often busy. Try again later, or enter the chain with "Add chain anyway".',
    );
    expect(trIn("de", "nearFailServerOsm")).toMatch(/OpenStreetMap.*später.*„Kette trotzdem hinzufügen“/);
    // no connection stays no connection, without the hint
    const off = reportSays(report({ ...failed, reason: "offline", id: "aldi-sued", name: "Aldi Süd" }));
    expect(off.notes.map((n) => n.key)).toEqual(["nearFailOffline"]);
    expect(trIn("de", "nearFailOffline")).toBe("Keine Verbindung.");
  });
  it("notes best effort, a cut reading with its reason and missing pins", () => {
    const s = reportSays(report({ hints: ["bestEffort", "cut"], reason: "limit", pinsMissing: 2 }));
    expect(s.notes.map((n) => n.key)).toEqual([
      "nearFailLimit",
      "nearHintBestEffort",
      "nearHintCut",
      "nearHintPinsMissing",
    ]);
  });
  it("says what helps when REWE has no postcode, and that a postcode search reads only the markets named for it (#645)", () => {
    const s = reportSays(
      report({ id: "rewe", name: "REWE", status: "failed", reason: "noPostcode", inRadius: 0, kept: 0 }),
    );
    expect(s.headline.key).toBe("nearFailed");
    expect(s.notes.map((n) => n.key)).toEqual(["nearFailNoPostcode"]);
    expect(trIn("de", "nearFailNoPostcode")).toBe(
      "Es fehlt die PLZ deines Ortes. Gib sie in die Ortszeile ein, tippe auf „Ort suchen“ und such noch einmal.",
    );
    expect(trIn("en", "nearFailNoPostcode")).toContain("Look up place");
    const found = reportSays(report({ id: "edeka", hints: ["postcodeOnly"] }));
    expect(found.notes.map((n) => n.key)).toEqual(["nearHintPostcodeOnly"]);
    for (const lang of ["de", "en"] as const)
      for (const k of ["nearHintPostcodeOnly", "nearOwnZipMissing"] as const) expect(trIn(lang, k)).not.toMatch(/[–—]/);
  });
  it("gives a chain that is not searched its reason", () => {
    expect(reportSays(report({ status: "notSearchable", why: "bot" })).headline.key).toBe("nearWhyBot");
  });
  it("offers 'add chain anyway' for none and failed, not for found", () => {
    expect(canAddAnyway(report({ status: "none" }))).toBe(true);
    expect(canAddAnyway(report({ status: "failed" }))).toBe(true);
    expect(canAddAnyway(report({ status: "found" }))).toBe(false);
  });
});

describe("mergeLine", () => {
  it("counts added, removed and kept (rows that were there and stay)", () => {
    const from = { raw: "x", nth: 0, index: 1, stop: {} } as never;
    const result = {
      rows: [{ from }, { from }, {}],
      removed: [{}],
      counts: {
        added: 1,
        filled: 1,
        removed: 1,
        pruned: 2,
        prunedFailed: ["penny"],
        outside: 0,
        dropped: 0,
        ignored: 0,
        failed: ["globus", "penny"],
      },
      written: [],
    } as unknown as MergeResult;
    expect(mergeLine(result)).toEqual({
      added: 1,
      removed: 1,
      kept: 2,
      filled: 1,
      outside: 0,
      pruned: 2,
      failed: ["Globus"],
      failedPruned: ["Penny"],
    });
  });
});

describe("rows without position, OpenStreetMap stops and edit results", () => {
  const groups = stopGroups(
    `## Branches\n\n${HEAD}| Aldi Nord | Aldi Nord | | | | auto |\n| Penny | Penny Near | Weg 1 | 50.95000, 6.97000 | 1111 | yes |\n`,
    HOME,
    15,
  );
  it("finds the row Add chain anyway works on, whatever its Use", () => {
    expect(chainStopRow(groups, "aldi-nord")?.use).toBe("auto");
    expect(chainStopRow(groups, "penny")).toBeUndefined();
    expect(chainStopRow(groups, "lidl")).toBeUndefined();
  });
  it("tells OpenStreetMap stops from others", () => {
    expect(hasOsmStops(groups)).toBe(false);
    const sued = stopGroups(`## Branches\n\n${HEAD}| Aldi Süd | A | W 1 | 50.95000, 6.97000 | 5 | auto |\n`, HOME, 15);
    expect(hasOsmStops(sued)).toBe(true);
  });
  it("says something for every edit that did not write, and nothing for the others", () => {
    expect(editSays("notFound")).toBe("nearEditChanged");
    expect(editSays("failed")).toBe("nearEditFailed");
    expect(editSays("clash")).toBe("nearAddClash");
    expect(editSays("written")).toBeUndefined();
    expect(editSays("noop")).toBeUndefined();
  });
});

describe("lidlRegionHint (#402)", () => {
  const known = (id: string): CatalogHeader => ({
    chain: "lidl",
    format: "chain",
    sources: [],
    misses: [],
    regions: [{ id, region: "901" }],
  });
  const place = "---\nplace: Köln\nplace-coordinates: [50.95, 6.9]\nradius: 5\n---\n";
  const table = (...rows: string[]) => `${place}# Stores\n\n## Branches\n\n${HEAD}${rows.join("\n")}\n`;
  const lidl = (id: string, use: string, at = "50.96, 6.90") =>
    `| Lidl | Lidl ${id} | Weg 3 | ${at} | ${id} | ${use} |`;
  it("is on for a used Lidl stop of the table or of a section without a region, off when the stop is switched off or the region is known", () => {
    const section = "# Stores\n\n## Lidl Hamm\n- Chain: lidl\n- Market: DE90002 · Lidl, Weg 5\n";
    expect(lidlRegionHint(section, undefined)).toBe(true);
    expect(lidlRegionHint(`${section.trim()}\n- Region: 901\n`, undefined)).toBe(false);
    expect(lidlRegionHint(table(lidl("DE90001", "yes")), undefined)).toBe(true);
    expect(lidlRegionHint(table(lidl("DE90001", "no")), undefined)).toBe(false);
    expect(lidlRegionHint(table(lidl("DE90001", "yes")), known("DE90001"))).toBe(false);
  });
  it("asks the market the plan uses: a stop the run does not read does not raise it", () => {
    // `auto` without coordinates, and `auto` outside the radius: not used, so the region of the used stop decides.
    const text = table(
      lidl("DE90001", "yes"),
      "| Lidl | Lidl Ohne | Weg 4 |  | DE90002 | auto |",
      lidl("DE90003", "auto", "52.50, 13.40"),
    );
    expect(lidlRegionHint(text, known("DE90001"))).toBe(false);
  });
  it("follows the nearest used stop: the national flyer is read when that one has no region, though a farther one has", () => {
    const text = table(lidl("DE90001", "yes", "50.96, 6.90"), lidl("DE90002", "yes", "51.30, 7.20"));
    expect(lidlRegionHint(text, known("DE90002"))).toBe(true);
    expect(lidlRegionHint(text, known("DE90001"))).toBe(false);
  });
  it("is off when a search found the region and no prices note exists yet: a new user's first search raises no hint", () => {
    const text = table(lidl("DE90001", "yes"));
    expect(lidlRegionHint(text, undefined)).toBe(true);
    expect(lidlRegionHint(text, undefined, { lidl: [{ id: "DE90001", region: "901" }] })).toBe(false);
    expect(lidlRegionHint(text, undefined, { lidl: [{ id: "DE90009", region: "901" }] })).toBe(true);
  });
});
