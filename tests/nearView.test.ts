// What the "Where do you shop?" block shows about the stops and results (#330, ADR 0012 D4 to D7).
import { describe, expect, it } from "vitest";
import {
  canAddAnyway,
  chainStopRow,
  editSays,
  hasChainRow,
  hasOsmStops,
  invalidStopCount,
  itemByMapId,
  mapStops,
  mergeLine,
  reportSays,
  routeIds,
  stopGroups,
  toggledUse,
} from "../src/nearView";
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
  it("takes one stop per chain: two `yes` stops of one chain give one stop, the one with the shorter tour", () => {
    const note = [
      "## Branches",
      "",
      `${HEAD}| Penny | Penny A | | 50.99000, 6.96000 | 1111 | yes |`,
      "| Penny | Penny B | | 50.94500, 7.04000 | 2222 | yes |",
      "| Lidl | Lidl | | 50.99500, 6.96000 | DE90003 | yes |",
    ].join("\n");
    expect(routeIds(stopGroups(note, HOME, 15), HOME).sort()).toEqual(["lidl|DE90003", "penny|1111"]);
  });
  it("routes `auto` stops inside the radius too (right after a search every row is `auto`)", () => {
    const note = [
      "## Branches",
      "",
      `${HEAD}| Penny | Penny A | | 50.95000, 6.96000 | 1111 | auto |`,
      "| Penny | Penny Far | | 51.20000, 7.40000 | 2222 | auto |",
      "| Lidl | Lidl | | 50.96000, 6.97000 | DE90003 | auto |",
      "| Kaufland | Kaufland | | 50.97000, 6.97000 | DE90004 | no |",
    ].join("\n");
    expect(routeIds(stopGroups(note, HOME, 15), HOME).sort()).toEqual(["lidl|DE90003", "penny|1111"]);
  });
  it("routes only the used stops, from the place", () => {
    expect(routeIds(groups, HOME)).toEqual(["penny|1111"]);
    expect(routeIds(groups, undefined)).toEqual([]);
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
  it("notes best effort, a cut reading with its reason and missing pins", () => {
    const s = reportSays(report({ hints: ["bestEffort", "cut"], reason: "limit", pinsMissing: 2 }));
    expect(s.notes.map((n) => n.key)).toEqual([
      "nearFailLimit",
      "nearHintBestEffort",
      "nearHintCut",
      "nearHintPinsMissing",
    ]);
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
      counts: { added: 1, filled: 1, removed: 1, outside: 0, dropped: 0, ignored: 0, failed: ["globus"] },
      written: [],
    } as unknown as MergeResult;
    expect(mergeLine(result)).toEqual({ added: 1, removed: 1, kept: 2, filled: 1, outside: 0, failed: ["Globus"] });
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
