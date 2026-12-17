// Which stores the list shows and the plan may use (#672, ADR 0012 D8).
import { describe, expect, it } from "vitest";
import { isUsed, placeOfText } from "../src/chainUse";
import { stopGroups, visibleGroups } from "../src/nearView";
import { planStops } from "../src/stopsPlan";
import { isShown } from "../src/storeScope";
import { planInput } from "../src/shopPlanItems";

const HOME = { lat: 50.94, lng: 6.96 };
const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const row = (chain: string, name: string, at: string, id: string, use: string) =>
  `| ${chain} | ${name} | | ${at} | ${id} | ${use} |`;
const NEAR = "50.95000, 6.97000";
const FAR = "52.50000, 13.40000";

const note = (rows: string[], extra = ""): string =>
  [
    "---",
    "place: Teststadt",
    "place-coordinates: 50.94, 6.96",
    "radius: 15",
    "---",
    "# Stores",
    "",
    "## Branches",
    "",
    HEAD + rows.join("\n"),
    "",
    extra,
  ].join("\n");

const names = (text: string): string[] =>
  visibleGroups(stopGroups(text, HOME, 15), false).groups.flatMap((g) => g.items.map((i) => i.name));

describe("which stores the list shows", () => {
  const rows = [
    row("Penny", "Near auto", NEAR, "1111", "auto"),
    row("Penny", "Near no", NEAR, "1112", "no"),
    row("Penny", "Far auto", FAR, "2222", "auto"),
    row("Penny", "Far no", FAR, "2223", "no"),
    row("Penny", "Far starred", FAR, "2224", "yes"),
    row("Lidl", "Far by hand", FAR, "hand:0123456789abcdef", "auto"),
    row("Aldi Nord", "No position", "", "", "auto"),
  ];
  it("hides the rows of an earlier place and keeps the others", () => {
    expect(names(note(rows)).sort()).toEqual(
      ["Far by hand", "Far starred", "Near auto", "Near no", "No position"].sort(),
    );
  });
  it("counts the hidden ones and shows all of them on request", () => {
    const groups = stopGroups(note(rows), HOME, 15);
    expect(visibleGroups(groups, false).hidden).toBe(2);
    const all = visibleGroups(groups, true);
    expect(all.groups.flatMap((g) => g.items)).toHaveLength(7);
    expect(
      all.groups
        .flatMap((g) => g.items)
        .filter((i) => i.hidden)
        .map((i) => i.name)
        .sort(),
    ).toEqual(["Far auto", "Far no"]);
  });
  it("drops a chain whose stores are all hidden", () => {
    const groups = visibleGroups(stopGroups(note([row("Penny", "Far", FAR, "2222", "auto")]), HOME, 15), false);
    expect(groups.groups).toEqual([]);
    expect(groups.hidden).toBe(1);
  });
  it("hides nothing without a place to measure from", () => {
    const groups = stopGroups(note(rows), undefined, 15);
    expect(visibleGroups(groups, false).hidden).toBe(0);
  });
  it("keeps the store an item is pinned to, one stop at most", () => {
    const pins = [
      "## Product choices",
      "",
      "| Item | Store | Product | Choice |",
      "| --- | --- | --- | --- |",
      "| Milk | Far auto | | buy here |",
    ].join("\n");
    const text = note(rows, pins);
    expect(names(text)).toContain("Far auto");
    expect(names(text)).not.toContain("Far no");
  });
  it("lists a store section of the beta, which has no row, as shown", () => {
    const text = note(
      [row("Penny", "Far", FAR, "2222", "auto")],
      "## Lidl Alt\n\n- Chain: Lidl\n- Market: DE90002 · Lidl, Weg 5\n",
    );
    expect(names(text)).toContain("Lidl Alt");
  });
});

describe("list and plan agree", () => {
  it("every store the plan uses is shown, and no hidden store is used", () => {
    const rows = [
      row("Penny", "Near auto", NEAR, "1111", "auto"),
      row("Penny", "Far auto", FAR, "2222", "auto"),
      row("Penny", "Far no", FAR, "2223", "no"),
      row("Penny", "Far starred", FAR, "2224", "yes"),
      row("Lidl", "Near no", NEAR, "3331", "no"),
      row("Lidl", "No position", "", "", "auto"),
    ];
    const text = note(rows);
    const place = placeOfText(text);
    const hiddenNames = new Set(
      stopGroups(text, HOME, 15).flatMap((g) => g.items.filter((i) => i.hidden).map((i) => i.name)),
    );
    for (const { stop } of planStops(text).stops) {
      if (isUsed(stop, place)) expect(isShown(stop, place)).toBe(true);
      if (hiddenNames.has(stop.name)) expect(isUsed(stop, place)).toBe(false);
    }
  });
  it("a hidden store gives the plan no stop to drive to", () => {
    const text = note([row("Penny", "Far", FAR, "2222", "auto")]);
    const input = planInput("- Milk\n", text);
    expect(input.stores.filter((s) => s.stop?.name === "Far")).toEqual([]);
  });
});
