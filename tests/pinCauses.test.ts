// The cause shown beside a choice by hand for a store the planner may not use (#690), one test per branch of the planner's own predicates (src/chainPlanInput.ts, src/chainCandidates.ts).
// Self-written notes; the planner's input is built the way the page builds it, so a "dead" choice is checked against the planner, not against a copy of its rule.
import { describe, expect, it } from "vitest";
import { planInput } from "../src/shopPlanItems";
import type { SearchState } from "../src/chainCandidates";

const LIST = "# Shopping list\n\n- [ ] Milch\n- [ ] Knoblauch\n";
const FM = (place = "Somewhere", coords = "[50, 8]") =>
  `---\nplace: ${place}\n${coords ? `place-coordinates: ${coords}\n` : ""}radius: 5\n---\n`;
const stop = (chain: string, name: string, at: string, id: string, use: string) =>
  `| ${chain} | ${name} | Street 1 | ${at} | ${id} | ${use} |`;
const TABLE = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const PRICES =
  "\n## Prices\n\n| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| Lidl | Milch |  | 1 |  |  |  | 2026-11-20 | manual |\n";
const PIN = (store: string) =>
  `\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Knoblauch | ${store} |  | buy here |\n`;
const note = (o: { fm?: string; stops?: string[]; store: string }) =>
  `${o.fm ?? FM()}# Stores\n\n## Lidl\n- Distance: 3 km\n\n${o.stops ? `## Branches\n\n${TABLE}${o.stops.join("\n")}\n` : ""}${PRICES}${PIN(o.store)}`;
const why = (text: string, store: string, searches: Record<string, SearchState> = {}) => {
  const input = planInput(LIST, text, { catalogs: {}, today: "2026-12-01", searches });
  return { cause: input.pinWhy?.[store]?.cause, dead: !input.stores.some((s) => s.name === store) };
};

describe("the cause of a choice for a store the planner may not use", () => {
  it("unknown: no chain and no store of that name", () => {
    expect(why(note({ store: "Nirgendwo" }), "Nirgendwo")).toEqual({ cause: "unknown", dead: true });
  });
  it("off: all stores of the chain are set to no", () => {
    const stops = [
      stop("Penny", "Penny A", "50.01, 8", "100001", "no"),
      stop("Penny", "Penny B", "50.02, 8", "100002", "no"),
    ];
    expect(why(note({ store: "Penny", stops }), "Penny")).toEqual({ cause: "off", dead: true });
  });
  it("region: the region rule rules the chain out for the place", () => {
    const fm = FM("80331 München", "");
    expect(why(note({ fm, store: "Aldi Nord" }), "Aldi Nord")).toEqual({ cause: "region", dead: true });
  });
  it("outside: the chain has stores and none is in use", () => {
    const stops = [stop("Penny", "Penny A", "50.9, 8", "100001", "auto")];
    expect(why(note({ store: "Penny", stops }), "Penny")).toEqual({ cause: "outside", dead: true });
  });
  it("noPlace: the stores are set to auto and the note has no place", () => {
    const stops = [stop("Penny", "Penny A", "50.01, 8", "100001", "auto")];
    expect(why(note({ fm: FM("Somewhere", ""), store: "Penny", stops }), "Penny")).toEqual({
      cause: "noPlace",
      dead: true,
    });
  });
  it("insideOff: a store inside the radius is set to no while another one is out of the radius", () => {
    const stops = [
      stop("Penny", "Penny A", "50.01, 8", "100001", "no"),
      stop("Penny", "Penny B", "50.9, 8", "100002", "auto"),
    ];
    expect(why(note({ store: "Penny", stops }), "Penny")).toEqual({ cause: "insideOff", dead: true });
  });
  it("noCoords: the stores have no position, so the radius cannot be checked", () => {
    const stops = [stop("Penny", "Penny A", "", "100001", "auto")];
    expect(why(note({ store: "Penny", stops }), "Penny")).toEqual({ cause: "noCoords", dead: true });
  });
  it("searchFailed: the search failed and the chain stays out with its stores out of use", () => {
    const stops = [stop("Penny", "Penny A", "50.9, 8", "100001", "auto")];
    expect(why(note({ store: "Penny", stops }), "Penny", { penny: "failed" }).cause).toBe("searchFailed");
  });
  it("searchNone: a complete search found no store", () => {
    expect(why(note({ store: "Penny" }), "Penny", { penny: "none" })).toEqual({ cause: "searchNone", dead: true });
  });
  it("noPrices: a chain that needs a store, a failed search and no note of its own fetch", () => {
    expect(why(note({ store: "Edeka" }), "EDEKA", { edeka: "failed" })).toEqual({ cause: "noPrices", dead: true });
  });
  it("noStore: no store in the note and no search yet", () => {
    expect(why(note({ store: "Penny" }), "Penny")).toEqual({ cause: "noStore", dead: true });
  });
  it("other: a chain with a store in use is no dead choice at all (the planner has it as a candidate)", () => {
    const stops = [stop("Penny", "Penny A", "50.01, 8", "100001", "yes")];
    expect(why(note({ store: "Penny", stops }), "Penny")).toEqual({ cause: "other", dead: false });
  });
});
