// The one candidate rule and the stop every chain chooses (#337, ADR 0012 D8): the four tests of the ADR, Aldi Süd best effort, rows without coordinates.
import { describe, expect, it } from "vitest";
import { chooseStop, placedStops, postcodeOf, regionExcludes } from "../src/chainCandidates";
import { planInput, runPlan } from "../src/shopPlanItems";
import type { Stop } from "../src/stops";

const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const PRICE =
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n";
const note = (opts: { place?: string; coords?: string; rows?: string[]; prices?: string[] } = {}) =>
  `---\nplace: ${opts.place ?? "50667 Köln"}\n${opts.coords === undefined ? "place-coordinates: [50.94, 6.96]\n" : opts.coords}radius: 15\n---\n# Stores\n\n## Branches\n\n${HEAD}${(opts.rows ?? []).join("\n")}\n\n## Prices\n\n${PRICE}${(opts.prices ?? []).join("\n")}\n`;
const price = (store: string) => `| ${store} | Milch | | 1,00 | 1 l | | | 2026-12-01 | manual |`;
const LIST = "# List\n\n- [ ] 1 l Milch\n";
const names = (text: string, searches?: Record<string, "none">) =>
  planInput(LIST, text, { catalogs: {}, today: "2026-12-02", ...(searches ? { searches } : {}) }).stores.map(
    (s) => s.name,
  );

describe("candidate rule (1) and (2)", () => {
  it("(1) a used stop with a position inside the radius makes the chain a candidate, on the route", () => {
    const t = note({ rows: ["| Penny | Penny Nord | Weg 1 | 50.95000, 6.96000 | 100001 | auto |"] });
    const i = planInput(LIST, t);
    expect(i.stores).toEqual([
      expect.objectContaining({
        name: "Penny",
        at: { lat: 50.95, lng: 6.96 },
        stop: { name: "Penny Nord", address: "Weg 1" },
      }),
    ]);
    expect(i.home).toEqual({ lat: 50.94, lng: 6.96 });
    expect(i.homeText).toBe("50667 Köln");
  });
  it("(1) an auto stop outside the radius is no candidate", () => {
    const t = note({ rows: ["| Penny | Penny Weit | | 53.55000, 10.00000 | 100001 | auto |"] });
    expect(names(t)).toEqual([]);
  });
  it("(2) a `ja` row without a position is a candidate, not on the route, and the chain is marked `ja`", () => {
    const t = note({ rows: ["| Penny | Penny Alt | | | 100002 | ja |"] });
    const s = planInput(LIST, t).stores[0];
    expect(s).toMatchObject({ name: "Penny", ja: true });
    expect(s.at).toBeUndefined();
  });
  it("(2) a `ja` row outside the radius still wins and is on the route", () => {
    const t = note({ rows: ["| Penny | Penny Weit | | 53.55000, 10.00000 | 100001 | ja |"] });
    expect(planInput(LIST, t).stores[0]).toMatchObject({ name: "Penny", ja: true, at: { lat: 53.55, lng: 10 } });
  });
  it("an auto row without a position never makes a chain a candidate (the migrated national entry, test 1 of the ADR)", () => {
    const t = note({ rows: ["| Aldi Nord | Aldi Nord | | | | auto |"] });
    expect(names(t)).toEqual([]);
  });
  it("a row set to `no` is never used", () => {
    const t = note({ rows: ["| Penny | Penny Nord | | 50.95000, 6.96000 | 100001 | no |"] });
    expect(names(t)).toEqual([]);
  });
});

describe("candidate rule (3), the search could not run", () => {
  it("Aldi Süd, no row, Overpass answered 502: a candidate that is not on the route", () => {
    const t = note({ prices: [price("Aldi Süd")] });
    const s = planInput(LIST, t).stores;
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ name: "Aldi Süd" });
    expect(s[0].at).toBeUndefined();
  });
  it("Aldi Süd is never excluded by the region rule", () => {
    expect(regionExcludes("aldi-sued", { text: "70173 Stuttgart" })).toBe(false);
    expect(names(note({ place: "70173 Stuttgart", coords: "", prices: [price("Aldi Süd")] }))).toEqual(["Aldi Süd"]);
  });
  it("a search that ran completely and found nothing drops the chain", () => {
    const t = note({ prices: [price("Penny")] });
    expect(names(t)).toEqual(["Penny"]);
    expect(names(t, { penny: "none" })).toEqual([]);
  });
  it("test 4: the table says Aldi Süd's area, no position known, no row: Aldi Nord is no candidate", () => {
    const t = note({ place: "78050 Villingen", coords: "", prices: [price("Aldi Nord")] });
    expect(regionExcludes("aldi-nord", { text: "78050 Villingen" })).toBe(true);
    expect(names(t)).toEqual([]);
  });
  it("a position lets the list decide: the region rule does not exclude Aldi Nord", () => {
    expect(regionExcludes("aldi-nord", { text: "78050 Villingen", coords: { lat: 48, lng: 8 } })).toBe(false);
  });
  it("test 3: a migrated row with a valid id and `ja` stays a candidate; the id gets its position when the search finds it", () => {
    const before = note({ rows: ["| Penny | Penny Alt | | | 100002 | ja |"] });
    expect(planInput(LIST, before).stores[0]).toMatchObject({ ja: true });
    const after = note({ rows: ["| Penny | Penny Alt | Weg 2 | 50.95000, 6.97000 | 100002 | ja |"] });
    expect(planInput(LIST, after).stores[0].at).toEqual({ lat: 50.95, lng: 6.97 });
  });
});

describe("the stop a chain chooses", () => {
  const stop = (id: string, lat?: number, lng?: number): Stop => ({
    chain: "Penny",
    chainId: "penny",
    name: id,
    address: "",
    id,
    use: "auto",
    ...(lat !== undefined ? { lat, lng } : {}),
  });
  const home = { lat: 50.94, lng: 6.96 };
  it("is the nearest used stop with a position", () => {
    expect(chooseStop([stop("far", 51.05, 6.96), stop("near", 50.95, 6.96)], home)?.id).toBe("near");
  });
  it("at a tie takes the stop of the price market", () => {
    const a = stop("a", 50.95, 6.96);
    const b = stop("b", 50.95, 6.96);
    expect(chooseStop([a, b], home)?.id).toBe("a");
    expect(chooseStop([a, b], home, "b")?.id).toBe("b");
  });
  it("takes the table order for stops without a position, and a stop with a position before one without", () => {
    expect(chooseStop([stop("first"), stop("second")], home)?.id).toBe("first");
    expect(chooseStop([stop("no"), stop("yes", 50.99, 6.9)], home)?.id).toBe("yes");
  });
  it("takes the table order without a home", () => {
    expect(chooseStop([stop("a", 51.05, 6.96), stop("b", 50.95, 6.96)], undefined)?.id).toBe("a");
  });
  it("is undefined without stops", () => {
    expect(chooseStop([], home)).toBeUndefined();
  });
  it("offers every stop with a position, in table order, and none cut", () => {
    const list = [
      stop("e", 51.5, 6.96),
      stop("no"),
      stop("c", 50.99, 6.96),
      stop("a", 50.95, 6.96),
      stop("d", 51.1, 6.96),
      stop("b", 50.96, 6.96),
    ];
    expect(placedStops(list, home).map((s) => s.id)).toEqual(["e", "c", "a", "d", "b"]);
  });
  it("offers no choice without a home or with fewer than two stops with a position", () => {
    expect(placedStops([stop("a", 50.95, 6.96), stop("b", 50.96, 6.96)], undefined)).toEqual([]);
    expect(placedStops([stop("a", 50.95, 6.96), stop("no")], home)).toEqual([]);
  });
  it("measures the tie to the nearest stop (round trip within 10 m, 5 m one way), so the choice does not drift with the table order", () => {
    // 0 m, 3 m and 8 m away: the 8 m one is not a tie of the nearest one, though it is of its neighbour
    const lat = (m: number) => 50.95 + m / 111195;
    const list = [stop("b", lat(3), 6.96), stop("c", lat(8), 6.96), stop("a", lat(0), 6.96)];
    expect(chooseStop(list, { lat: 50.9, lng: 6.96 })?.id).toBe("b");
    expect(chooseStop([...list].reverse(), { lat: 50.9, lng: 6.96 })?.id).toBe("a");
    expect(chooseStop([stop("x", lat(8), 6.96), stop("y", lat(0), 6.96)], { lat: 50.9, lng: 6.96 })?.id).toBe("y");
  });
});

describe("the plan with stops", () => {
  it("routes to the chosen stop and costs the round trip", () => {
    const t = note({
      rows: [
        "| Penny | Penny Weit | | 51.04000, 6.96000 | 100001 | auto |",
        "| Penny | Penny Nah | | 50.95000, 6.96000 | 100002 | auto |",
      ],
      prices: [price("Penny")],
    });
    const i = planInput(LIST, t);
    const r = runPlan(i, { today: "2026-12-02", mode: "atMost" });
    expect(r.tour).toBe(true);
    expect(r.best?.route?.km).toBeCloseTo(2 * 1.1, 0);
  });
});

describe("postcodeOf", () => {
  it("reads a postcode out of a place text", () => {
    expect(postcodeOf("50667 Köln")).toBe("50667");
    expect(postcodeOf("Köln")).toBeUndefined();
    expect(postcodeOf("123456")).toBeUndefined();
    expect(postcodeOf(undefined)).toBeUndefined();
  });
});
