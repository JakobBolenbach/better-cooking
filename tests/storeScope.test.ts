// Which stores the list shows and the plan may use (#672, ADR 0012 D8).
import { describe, expect, it } from "vitest";
import { inRadius, isUsed, placeOfText } from "../src/chainUse";
import { keyerOf } from "../src/chainKeys";
import { stopChainId } from "../src/chainUse";
import { afterEdit, allBehind, stopGroups, splitGroups } from "../src/nearView";
import { planStops } from "../src/stopsPlan";
import { isShown } from "../src/storeScope";
import { planInput } from "../src/shopPlanItems";
import { distanceKm } from "../src/stopGeo";

const HOME = { lat: 50.94, lng: 6.96 };
const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const row = (chain: string, name: string, at: string, id: string, use: string) =>
  `| ${chain} | ${name} | | ${at} | ${id} | ${use} |`;
const NEAR = "50.95000, 6.97000";
const FAR = "52.50000, 13.40000";
const FRONT = "---\nplace: Teststadt\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n";

const note = (rows: string[], front = FRONT): string =>
  `${front}# Stores\n\n## Branches\n\n${HEAD}${rows.join("\n")}\n`;

/** The list as the page builds it: the place read from the note itself. */
const groupsOf = (text: string) => {
  const place = placeOfText(text);
  return stopGroups(text, place.coords, place.radius);
};
const names = (text: string): string[] => splitGroups(groupsOf(text)).shown.flatMap((g) => g.items.map((i) => i.name));

describe("which stores the list shows", () => {
  const rows = [
    row("Penny", "Near auto", NEAR, "1111", "auto"),
    row("Penny", "Near no", NEAR, "1112", "no"),
    row("Penny", "Far auto", FAR, "2222", "auto"),
    row("Penny", "Far no", FAR, "2223", "no"),
    row("Penny", "Far set to yes", FAR, "2224", "yes"),
    row("Lidl", "Far by hand", FAR, "hand:0123456789abcdef", "auto"),
    row("Aldi Nord", "No position", "", "", "auto"),
  ];
  it("hides the rows outside the radius and keeps the others", () => {
    expect(names(note(rows)).sort()).toEqual(
      ["Far by hand", "Far set to yes", "Near auto", "Near no", "No position"].sort(),
    );
  });
  it("counts the hidden ones, and a row kept for the session is not among them", () => {
    const groups = groupsOf(note(rows));
    const split = splitGroups(groups);
    expect(split.hidden).toBe(2);
    expect(split.behind.flatMap((g) => g.items.map((i) => i.name)).sort()).toEqual(["Far auto", "Far no"]);
    const far = groups.flatMap((g) => g.items).find((i) => i.name === "Far auto")!;
    expect(splitGroups(groups, new Set([far.mapId!])).hidden).toBe(1);
  });
  it("drops a chain whose stores are all hidden from the shown ones", () => {
    const split = splitGroups(groupsOf(note([row("Penny", "Far", FAR, "2222", "auto")])));
    expect(split.shown).toEqual([]);
    expect(split.hidden).toBe(1);
  });
  it("hides nothing for a note that has no place", () => {
    const text = note(rows, "");
    expect(placeOfText(text).coords).toBeUndefined();
    expect(splitGroups(groupsOf(text)).hidden).toBe(0);
  });
  it("follows the place: the same note shows other stores for another place", () => {
    const text = note(rows);
    const at = (home: typeof HOME) =>
      splitGroups(stopGroups(text, home, 15)).shown.flatMap((g) => g.items.map((i) => i.name));
    expect(at(HOME)).toContain("Near auto");
    expect(at({ lat: 52.5, lng: 13.4 })).toContain("Far auto");
    expect(at({ lat: 52.5, lng: 13.4 })).not.toContain("Near auto");
  });
  it("keeps a row exactly on the radius, as the plan does", () => {
    const stop = planStops(note([row("Penny", "Edge", NEAR, "1111", "auto")])).stops[0].stop;
    const km = distanceKm(HOME, { lat: stop.lat!, lng: stop.lng! });
    const keyer = keyerOf(note([]));
    expect(inRadius(stop, { coords: HOME, radius: km })).toBe(true);
    expect(isShown(stop, { coords: HOME, radius: km }, keyer)).toBe(true);
    expect(isShown(stop, { coords: HOME, radius: km - 0.01 }, keyer)).toBe(false);
  });
  it("keeps a `no` row in sight when it keeps its chain switched off", () => {
    const text = note([
      row("Lidl", "Lidl Far", FAR, "DE90001", "no"),
      row("Penny", "Penny Far no", FAR, "2223", "no"),
      row("Penny", "Penny Far auto", FAR, "2224", "auto"),
    ]);
    expect(names(text)).toEqual(["Lidl Far"]);
    // The plan: the chain is switched off whatever the place, no candidate.
    const input = planInput("- Milk\n", text);
    expect(input.stores.some((s) => /lidl/i.test(s.id))).toBe(false);
  });
});

describe("list and plan agree", () => {
  it("every store the plan uses is shown, and no hidden store is used, by chain and id", () => {
    const rows = [
      row("Penny", "Same name", NEAR, "1111", "auto"),
      row("Penny", "Same name", FAR, "2222", "auto"),
      row("Penny", "Same name", FAR, "2223", "no"),
      row("Penny", "Same name", FAR, "2224", "yes"),
      row("Lidl", "Near no", NEAR, "3331", "no"),
      row("Lidl", "No position", "", "", "auto"),
    ];
    const text = note(rows);
    const place = placeOfText(text);
    const key = (c: string | undefined, id: string | undefined) => `${c}|${id ?? ""}`;
    const hidden = new Set(
      groupsOf(text).flatMap((g) => g.items.filter((i) => i.hidden).map((i) => key(i.chainId, i.id))),
    );
    expect(hidden.size).toBe(2);
    for (const { stop } of planStops(text).stops) {
      const k = key(stopChainId(stop), stop.id);
      expect(isUsed(stop, place) && hidden.has(k)).toBe(false);
      if (isUsed(stop, place)) expect(isShown(stop, place, keyerOf(text))).toBe(true);
    }
  });
  it("a hidden `auto` store gives the plan no stop to drive to", () => {
    const input = planInput("- Milk\n", note([row("Penny", "Far", FAR, "2222", "auto")]));
    expect(input.stores.filter((s) => s.stop?.name === "Far")).toEqual([]);
  });
});

describe("rows edited in this session (#672)", () => {
  const text = note([
    row("Penny", "Near", NEAR, "1111", "auto"),
    row("Penny", "Far", FAR, "2222", "yes"),
    row("Lidl", "Far Lidl", FAR, "DE90003", "auto"),
  ]);
  const groups = groupsOf(text);
  const far = groups.flatMap((g) => g.items).find((i) => i.name === "Far")!;
  const lidl = groups.flatMap((g) => g.items).find((i) => i.name === "Far Lidl")!;
  it("holds a used row in the block only while the hold is given", () => {
    // `Far` is set to yes, so by the rules it is shown; held, it stays behind the line.
    expect(splitGroups(groups).shown.flatMap((g) => g.items.map((i) => i.name))).toContain("Far");
    const held = splitGroups(groups, new Set(), new Set([far.mapId!]));
    expect(held.behind.flatMap((g) => g.items.map((i) => i.name))).toContain("Far");
    expect(held.hidden).toBe(2);
    expect(splitGroups(groups, new Set(), new Set()).hidden).toBe(1);
  });
  it("sorts an edit into the kept or the held set, and ignores a row without a map id", () => {
    const empty = { keep: new Set<string>(), hold: new Set<string>() };
    expect([...afterEdit(empty, far, true).hold]).toEqual([far.mapId]);
    expect([...afterEdit(empty, far, false).keep]).toEqual([far.mapId]);
    expect(afterEdit(empty, {}, true)).toBe(empty);
  });
  it("tells whether all rows of a chain are behind the line", () => {
    const split = splitGroups(groups);
    expect(allBehind(groups, split.shown, "lidl")).toBe(true);
    expect(allBehind(groups, split.shown, "penny")).toBe(false);
    expect(allBehind(groups, split.shown, "kaufland")).toBe(false);
    expect(lidl.hidden).toBe(true);
  });
});
