// The chains in use and the representative market (#327, ADR 0012 D1, D8, D14): nearest used stop with the chain's own market id, markets
// unlisted within 7 days skipped, stops without an own id (hand:, osm:) never a market, no place needed for Aldi.
import { describe, expect, it } from "vitest";
import { chainTargets, isUsed, marketStops, placeOfText } from "../src/chainUse";
import type { CatalogHeader } from "../src/priceCatalog";

const TODAY = "2026-12-08";
const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const note = (rows: string[], front = "") => `${front}# Stores\n\n## Branches\n\n${HEAD}${rows.join("\n")}\n`;
// Köln-ish place; the three Penny stops lie 1, 5 and 12 km away from it.
const FRONT = "---\nplace: Köln\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n";
const P1 = "| Penny | Penny Nah | x | 50.95000, 6.96000 | 100001 | auto |";
const P2 = "| Penny | Penny Mitte | y | 50.98000, 6.99000 | 100002 | auto |";
const P3 = "| Penny | Penny Fern | z | 51.04000, 7.05000 | 100003 | yes |";
const targets = (
  rows: string[],
  headers: Record<string, CatalogHeader | undefined> = {},
  front = FRONT,
  force = false,
) => chainTargets(note(rows, front), headers, TODAY, force);
const ids = (t: ReturnType<typeof targets>) => t.map((x) => x.id);
const header = (over: Partial<CatalogHeader>): CatalogHeader => ({ chain: "penny", sources: [], misses: [], ...over });

describe("which chains are in use", () => {
  it("a chain with a used stop; `no` never; an auto stop outside the radius not, a `yes` stop outside it yes", () => {
    const far = "| Lidl | Lidl Weit | x | 53.55000, 10.00000 | DE12345 | auto |";
    const farYes = "| Kaufland | Kaufland Weit | x | 53.55000, 10.00000 | DE1234 | yes |";
    const no = "| Globus | Globus Nein | x | 50.95000, 6.96000 | rie/bochum | no |";
    expect(ids(targets([P1, far, farYes, no]))).toEqual(["penny", "kaufland"]);
  });
  it("without place coordinates a `yes` stop is used and an `auto` stop is not: there is no radius to measure it by", () => {
    const far = "| Lidl | Lidl Weit | x | 53.55000, 10.00000 | DE12345 | auto |";
    const yes = "| Lidl | Lidl Ja | x | 53.55000, 10.00000 | DE12346 | yes |";
    expect(ids(targets([P1, far, yes], {}, ""))).toEqual(["lidl"]);
  });
  it("an auto row without coordinates (a migrated national entry) never makes a chain used: not fetched, not a candidate (D8, D15)", () => {
    const national = "| Aldi Nord | Aldi Nord |  |  |  | auto |";
    expect(ids(targets([national]))).toEqual([]);
    expect(ids(targets([national], {}, ""))).toEqual([]);
    expect(ids(targets(["| Aldi Nord | Aldi Nord |  |  |  | yes |"]))).toEqual(["aldi-nord"]);
  });
  it("stops of one chain are one chain, whatever the spelling of the chain text", () => {
    const rows = ["| Aldi Nord | A | x |  |  | yes |", "| aldi-nord | B | x |  |  | yes |"];
    expect(targets(rows)).toHaveLength(1);
    expect(targets(rows)[0]).toMatchObject({ id: "aldi-nord", name: "Aldi Nord", status: "ready", market: null });
  });
  it("a chain that is not built is unknown, named as the stop says", () => {
    expect(targets(["| Netto | Netto Mitte | x |  |  | yes |"])[0]).toMatchObject({ id: "netto", status: "unknown" });
  });
  it("isUsed", () => {
    const place = placeOfText(FRONT);
    expect(isUsed({ chain: "Penny", name: "x", address: "", use: "no" }, place)).toBe(false);
    expect(isUsed({ chain: "Penny", name: "x", address: "", use: "auto", lat: 53.55, lng: 10 }, place)).toBe(false);
    expect(isUsed({ chain: "Penny", name: "x", address: "", use: "yes", lat: 53.55, lng: 10 }, place)).toBe(true);
  });
});

describe("the representative market", () => {
  it("is the nearest used stop to the place that has the chain's own id", () => {
    const t = targets([P3, P2, P1])[0];
    expect(t.market).toMatchObject({ id: "100001", label: "x", lat: 50.95, lon: 6.96 });
    expect(t.candidates.map((m) => m.id)).toEqual(["100001", "100002", "100003"]);
  });
  it("without place coordinates it is the first used stop with an id in table order", () => {
    expect(targets([P3, P2, P1], {}, "")[0].market?.id).toBe("100003");
  });
  it("a stop with a hand: or osm: id never counts, however near; Aldi Nord and Aldi Süd need none", () => {
    const hand = "| Penny | Penny Hand | x | 50.94000, 6.96000 | hand:0123abcd | yes |";
    const osm = "| Penny | Penny Osm | x | 50.94100, 6.96000 | osm:node/123 | yes |";
    expect(targets([hand, osm, P2])[0].candidates.map((m) => m.id)).toEqual(["100002"]);
    expect(targets([hand, osm])[0]).toMatchObject({ status: "noMarket", market: null });
    expect(targets(["| Aldi Süd | Aldi Süd |  |  |  | yes |"])[0]).toMatchObject({ status: "ready", market: null });
  });
  it("stops without coordinates come after those with, in table order", () => {
    const noCoords = "| Penny | Penny Alt |  |  | 100009 | yes |";
    expect(targets([noCoords, P2, P1])[0].candidates.map((m) => m.id)).toEqual(["100001", "100002", "100009"]);
  });
  it("skips a market listed as unlisted within 7 days; after 7 days it is looked at again; a forced fetch ignores the list", () => {
    const listed = (day: string) => ({ penny: header({ unlisted: [{ id: "100001", day }] }) });
    expect(targets([P1, P2], listed("2026-12-05"))[0].candidates.map((m) => m.id)).toEqual(["100002"]);
    expect(targets([P1, P2], listed("2026-12-01"))[0].candidates.map((m) => m.id)).toEqual(["100001", "100002"]);
    expect(targets([P1, P2], listed("2026-12-05"), FRONT, true)[0].candidates.map((m) => m.id)).toEqual([
      "100001",
      "100002",
    ]);
  });
  it("when every market is unlisted the chain is marketGone, not noMarket and not paused", () => {
    const t = targets([P1], { penny: header({ unlisted: [{ id: "100001", day: "2026-12-07" }] }) })[0];
    expect(t).toMatchObject({ status: "marketGone", candidates: [], market: null });
  });
  it("keeps the region the note holds for that very market, else the one of a store section of the beta", () => {
    const h = { penny: header({ market: "100001", region: "12A-03-45", nextRegion: "12A-04-45" }) };
    expect(targets([P1, P2], h)[0].market).toMatchObject({
      id: "100001",
      region: "12A-03-45",
      nextRegion: "12A-04-45",
    });
    expect(targets([P2, P1], h)[0].candidates[1]).not.toHaveProperty("region");
    const beta = "# Stores\n\n## Lidl A\n- Chain: lidl\n- Market: DE90001 · x\n- Region: 901\n";
    expect(chainTargets(beta, {}, TODAY)[0].market).toMatchObject({ id: "DE90001", region: "901" });
  });
  it("marketStops orders by distance and is stable", () => {
    const stops = targets([P3, P2, P1])[0].stops;
    expect(marketStops(stops, "penny", { lat: 50.94, lng: 6.96 }).map((s) => s.id)).toEqual([
      "100001",
      "100002",
      "100003",
    ]);
    expect(marketStops(stops, "penny", undefined).map((s) => s.id)).toEqual(["100003", "100002", "100001"]);
  });
});

describe("a chain without a market that is a plan candidate by rule (3) is a fetch target (ADR 0012 D8)", () => {
  const withSearches = (rows: string[], searches: Record<string, "none" | "failed">, headers = {}, front = FRONT) =>
    chainTargets(note(rows, front), headers, TODAY, false, searches);
  it("Aldi Süd, no stop, no note, its search failed: a target without a market, after the chains in use", () => {
    const t = withSearches([P1], { "aldi-sued": "failed" });
    expect(ids(t)).toEqual(["penny", "aldi-sued"]);
    expect(t[1]).toMatchObject({ status: "ready", market: null, stops: [], wide: true });
    expect(t[0].wide).toBeUndefined();
  });
  it("a chain with a used stop is no `wide` target: only that one may send the list's product paths", () => {
    const own = "| Aldi Süd | Aldi Süd Nah | x | 50.95000, 6.96000 |  | yes |";
    const t = withSearches([P1, own], { "aldi-sued": "failed" });
    expect(t.find((x) => x.id === "aldi-sued")?.wide).toBeUndefined();
  });
  it("is none without an answer and without a note of its own; a complete empty answer drops it", () => {
    expect(ids(withSearches([P1], {}))).toEqual(["penny"]);
    expect(ids(withSearches([P1], { "aldi-sued": "none" }))).toEqual(["penny"]);
  });
  it("Aldi Süd without an answer stays while a note of its own fetch exists, not for a note of the reference fetch", () => {
    expect(ids(withSearches([P1], {}, { "aldi-sued": header({ chain: "aldi-sued" }) }))).toEqual([
      "penny",
      "aldi-sued",
    ]);
    expect(ids(withSearches([P1], {}, { "aldi-sued": header({ chain: "aldi-sued", reference: true }) }))).toEqual([
      "penny",
    ]);
  });
  it("a chain whose stops are all `no` is never a target; one `no` beside an `auto` stop outside the radius is not off", () => {
    const no = "| Aldi Süd | Aldi Süd Nein | x | 50.95000, 6.96000 |  | no |";
    const far = "| Aldi Süd | Aldi Süd Weit | x | 53.55000, 10.00000 |  | auto |";
    expect(ids(withSearches([P1, no], { "aldi-sued": "failed" }))).toEqual(["penny"]);
    expect(ids(withSearches([P1, no, far], { "aldi-sued": "failed" }))).toEqual(["penny", "aldi-sued"]);
  });
  it("a chain that needs a market is never one, and nothing without a place or a stop", () => {
    expect(ids(withSearches([P1], { kaufland: "failed" }))).toEqual(["penny"]);
    expect(ids(withSearches([], { "aldi-sued": "failed" }, {}, ""))).toEqual([]);
  });
  it("Aldi Nord by the region rule: not where the table says Aldi Süd's area and no position is known", () => {
    const sued = "---\nplace: 78050 Villingen\n---\n";
    expect(ids(withSearches(["| Penny | P | x | | 100001 | yes |"], { "aldi-nord": "failed" }, {}, sued))).toEqual([
      "penny",
    ]);
    expect(ids(withSearches([P1], { "aldi-nord": "failed" }))).toEqual(["penny", "aldi-nord"]);
  });

  it("a target carries the regions the device's search found for its chain, and its market reads them (#402)", () => {
    const lidl = "| Lidl | Lidl Nah | x | 50.95000, 6.96000 | DE90001 | auto |";
    const found = {
      lidl: [
        { id: "DE90001", region: "901" },
        { id: "DE90002", region: "902" },
      ],
    };
    const [t] = chainTargets(note([lidl], FRONT), {}, TODAY, false, {}, found);
    expect(t.found).toEqual(found.lidl);
    expect(t.market?.region).toBe("901");
    expect(chainTargets(note([lidl], FRONT), {}, TODAY)[0].found).toBeUndefined();
  });
});
