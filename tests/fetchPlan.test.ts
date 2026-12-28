import { describe, expect, it } from "vitest";
import { chainOf } from "../src/chains";
import {
  dueItems,
  freshWindow,
  newWeekSince,
  offersDue,
  offersFresh,
  pausedUntil,
  pendingFrom,
  planStore,
  wantedOf,
} from "../src/fetchPlan";
import { priceUsable } from "../src/shopPrices";
import type { CatalogHeader, RegularRow } from "../src/priceCatalog";

const header = (over: Partial<CatalogHeader> = {}): CatalogHeader => ({
  chain: "aldi-nord",
  sources: [],
  misses: [],
  ...over,
});
const row = (product: string, seen: string, over: Partial<RegularRow> = {}): RegularRow => ({
  product,
  brand: "",
  price: 1,
  amount: "1 kg",
  unitPrice: "",
  seen,
  kind: "regular",
  id: product,
  page: `/p/${product.toLowerCase().replace(/ /g, "-")}`,
  ...over,
});

describe("offers are fresh per offer week", () => {
  // 2026-12-02 is a Wednesday.
  const week = { from: "2026-11-30", until: "2026-12-05" };
  it("fresh when fetched inside the current week", () => {
    expect(offersFresh(header({ fetched: "2026-12-01T08:00", week }), "2026-12-02")).toBe(true);
  });
  it.each([
    ["Saturday, the last day", "2026-12-05", true],
    ["Sunday", "2026-12-06", false],
    ["Monday", "2026-12-07", false],
  ])("a week that ends on Saturday is as fresh as its offers are usable: %s (#717)", (_, day, valid) => {
    expect(offersFresh(header({ fetched: "2026-12-01", week }), day)).toBe(valid);
    expect(priceUsable(week, day)).toBe(valid);
  });
  it("stale when fetched in the week before", () => {
    expect(offersFresh(header({ fetched: "2026-11-27", week }), "2026-12-02")).toBe(false);
  });
  it("never fetched, or only attempted, is not fresh", () => {
    expect(offersFresh(undefined, "2026-12-02")).toBe(false);
    expect(offersFresh(header({ attempt: { day: "2026-12-02", result: "blocked" } }), "2026-12-02")).toBe(false);
  });
  it("without a week it is Monday to Sunday around today", () => {
    expect(freshWindow(header(), "2026-12-02")).toEqual({ from: "2026-11-30", until: "2026-12-06" });
    expect(offersFresh(header({ fetched: "2026-11-30" }), "2026-12-02")).toBe(true);
  });
  it("names the day the new week started", () => {
    expect(newWeekSince(header({ week }), "2026-12-06")).toBe("2026-12-06");
    expect(newWeekSince(header({ week }), "2026-12-07")).toBe("2026-12-06");
    expect(newWeekSince(header({ week }), "2026-12-02")).toBeUndefined();
    expect(newWeekSince(header(), "2026-12-07")).toBeUndefined();
  });
});

describe("a note that holds only the coming week (#704)", () => {
  // Fetched on Sunday 2026-12-06: the flyer online was already the one of the week from Monday.
  const ahead = header({ fetched: "2026-12-06T10:00", week: { from: "2026-12-07", until: "2026-12-12" } });
  it("is not due until the week starts, and the chain is not asked for offers again", () => {
    expect(planStore(chainOf("aldi-sued")!, { header: ahead, regular: [] }, [], "2026-12-06").offers).toBe(false);
    expect(pendingFrom(ahead, "2026-12-06")).toBe("2026-12-07");
  });
  it("is due from the first day of that week, and on a tap of 'Fetch again'", () => {
    const chain = chainOf("aldi-sued")!;
    expect(planStore(chain, { header: ahead, regular: [] }, [], "2026-12-07").offers).toBe(true);
    expect(planStore(chain, { header: ahead, regular: [] }, [], "2026-12-06", { force: true }).offers).toBe(true);
  });
  it("needs a successful fetch and a start that is at most a week away", () => {
    const attempt = header({ week: { from: "2026-12-07", until: "2026-12-12" } });
    expect(offersDue(attempt, "2026-12-06")).toBe(true);
    const far = header({ fetched: "2026-12-06", week: { from: "2027-01-04", until: "2027-01-09" } });
    expect(offersDue(far, "2026-12-06")).toBe(true);
  });
});

describe("pause after a refusal", () => {
  it("blocked and changed pause for 7 days from the attempt", () => {
    const h = (result: "blocked" | "changed" | "ok" | "offline" | "unlisted") =>
      header({ attempt: { day: "2026-12-01", result } });
    expect(pausedUntil(h("blocked"), "2026-12-02")).toBe("2026-12-08");
    expect(pausedUntil(h("changed"), "2026-12-07")).toBe("2026-12-08");
    expect(pausedUntil(h("changed"), "2026-12-08")).toBeUndefined();
    expect(pausedUntil(h("ok"), "2026-12-02")).toBeUndefined();
    expect(pausedUntil(h("offline"), "2026-12-02")).toBeUndefined();
    // a market that is not in the chain's list pauses nothing: the next stop is tried (D14), the `unlisted` entries decide
    expect(pausedUntil(h("unlisted"), "2026-12-02")).toBeUndefined();
    expect(pausedUntil(undefined, "2026-12-02")).toBeUndefined();
  });
});

describe("a parser fix ends a pause after a changed page (#717)", () => {
  const paused = (result: "changed" | "blocked", parser?: string, chain = "aldi-sued") =>
    pausedUntil(header({ chain, attempt: { day: "2026-12-26", result }, ...(parser ? { parser } : {}) }), "2026-12-28");
  it("a changed page read by an older parser version pauses nothing", () => {
    // What a note of 1.4.1-beta.4 and beta.5 holds.
    expect(paused("changed", "aldi-sued@1")).toBeUndefined();
  });
  it("a note written by a newer parser stays paused: an older plugin on a second device does not lift it", () => {
    expect(paused("changed", "aldi-sued@3")).toBe("2027-01-02");
    expect(paused("changed", "aldi-sued@10")).toBe("2027-01-02");
  });
  it("takes the parser of the chain it is given", () => {
    const h = header({ chain: "aldi-sued", parser: "x@1", attempt: { day: "2026-12-26", result: "changed" } });
    expect(pausedUntil(h, "2026-12-28", { parser: "x@2" })).toBeUndefined();
    expect(pausedUntil(h, "2026-12-28", { parser: "x@1" })).toBe("2027-01-02");
  });
  it("the same parser version stays paused", () => {
    expect(paused("changed", chainOf("aldi-sued")!.parser)).toBe("2027-01-02");
  });
  it("a refusal stays: no parser mends it", () => {
    expect(paused("blocked", "aldi-sued@1")).toBe("2027-01-02");
  });
  it("without a stored version, or for a chain the plugin does not know, the 7 days hold", () => {
    expect(paused("changed")).toBe("2027-01-02");
    expect(paused("changed", "x@1", "x")).toBe("2027-01-02");
  });
});

describe("regular prices that are due", () => {
  const items = wantedOf([
    { key: "zwiebeln", name: "Zwiebeln" },
    { key: "milch", name: "Milch", unit: "ml" },
    { key: "zwiebeln", name: "Zwiebeln" },
  ]);
  it("takes each key once", () => {
    expect(items.map((i) => i.key)).toEqual(["zwiebel", "milch"]);
  });
  it("everything is due without a note", () => {
    expect(dueItems(items, undefined, "2026-12-02").map((i) => i.key)).toEqual(["zwiebel", "milch"]);
  });
  it("a fresh regular row for the item makes it not due", () => {
    const c = { header: header(), regular: [row("Zwiebeln rot", "2026-11-20")] };
    expect(dueItems(items, c, "2026-12-02").map((i) => i.key)).toEqual(["milch"]);
  });
  it("a fresh full-fat row makes a light line not due: the plan prices it as an estimate (issue #363)", () => {
    const light = wantedOf([{ key: "light feta", name: "Light Feta" }]);
    const c = { header: header(), regular: [row("Feta Käse", "2026-11-20")] };
    expect(dueItems(light, c, "2026-12-02")).toEqual([]);
    expect(dueItems(light, { header: header(), regular: [row("Joghurt", "2026-11-20")] }, "2026-12-02")).toHaveLength(
      1,
    );
  });
  it("a stale light row stays due when a fresh full-fat row exists: the light row prices the line (issue #363)", () => {
    const light = wantedOf([{ key: "light feta", name: "Light Feta" }]);
    const stale = { header: header(), regular: [row("Feta light", "2026-09-20"), row("Feta Käse", "2026-11-20")] };
    expect(dueItems(light, stale, "2026-12-02")).toHaveLength(1);
    const fresh = { header: header(), regular: [row("Feta light", "2026-11-20"), row("Feta Käse", "2026-09-20")] };
    expect(dueItems(light, fresh, "2026-12-02")).toEqual([]);
  });
  it("a fresh variant row does not keep a plain line fresh while a stale real row exists (issue #363)", () => {
    const plain = wantedOf([{ key: "frischkaese", name: "Frischkäse" }]);
    for (const variant of ["Frischkäse leicht", "Frischkäse light"]) {
      const c = { header: header(), regular: [row(variant, "2026-11-20"), row("Frischkäse", "2026-09-20")] };
      expect(dueItems(plain, c, "2026-12-02")).toHaveLength(1);
    }
    const only = { header: header(), regular: [row("Frischkäse leicht", "2026-11-20")] };
    expect(dueItems(plain, only, "2026-12-02")).toEqual([]);
  });
  it("a row older than 30 days is due again, and its page is read first", () => {
    const c = { header: header(), regular: [row("Zwiebeln rot", "2026-10-20")] };
    const due = dueItems(items, c, "2026-12-02");
    expect(due[0]).toMatchObject({ key: "zwiebel", pages: ["/p/zwiebeln-rot"] });
  });
  it("an earlier row never makes an item fresh and gives no page", () => {
    const c = { header: header(), regular: [row("Zwiebeln rot", "2026-12-01", { kind: "earlier", page: "" })] };
    const due = dueItems(items, c, "2026-12-02");
    expect(due.map((i) => i.key)).toContain("zwiebel");
    expect(due.find((i) => i.key === "zwiebel")?.pages).toBeUndefined();
  });
  it("a fresh row of a Fristo brand of the table makes its kind not due; the same row of another chain does not", () => {
    const water = [{ key: "mineralwasser", name: "Mineralwasser" }];
    const rows = [row("Naturell", "2026-11-20", { brand: "SilberQuelle" })];
    expect(dueItems(water, { header: header({ chain: "fristo" }), regular: rows }, "2026-12-02")).toEqual([]);
    expect(dueItems(water, { header: header({ chain: "penny" }), regular: rows }, "2026-12-02")).toHaveLength(1);
  });
  it("a row of a product that does not fit the item is no row of it", () => {
    const c = { header: header(), regular: [row("Röstzwiebeln", "2026-12-01")] };
    expect(dueItems(items, c, "2026-12-02").map((i) => i.key)).toContain("zwiebel");
  });
  it("a miss of the last 30 days is not asked again; an older one is", () => {
    const miss = (day: string) => ({ header: header({ misses: [{ key: "milch", day }] }), regular: [] });
    expect(dueItems(items, miss("2026-11-20"), "2026-12-02").map((i) => i.key)).toEqual(["zwiebel"]);
    expect(dueItems(items, miss("2026-10-20"), "2026-12-02").map((i) => i.key)).toEqual(["zwiebel", "milch"]);
  });
  it("at most three pages per item", () => {
    const rows = ["a", "b", "c", "d", "e"].map((s) => row(`Zwiebeln ${s}`, "2026-01-01", { id: s }));
    const due = dueItems(items, { header: header(), regular: rows }, "2026-12-02");
    expect(due[0].pages).toHaveLength(3);
  });
  it("a refused product (no, ai-no) makes the item due and gives no page; a refusal at another store does not count", () => {
    const c = { header: header(), regular: [row("Zwiebeln rot", "2026-12-01")] };
    const no = (choice: "no" | "ai-no", store = "Aldi") => [
      { item: "Zwiebeln", store, product: "Zwiebeln rot", choice },
    ];
    for (const choice of ["no", "ai-no"] as const) {
      const due = dueItems(items, c, "2026-12-02", { choices: no(choice), store: "Aldi" });
      expect(due.find((i) => i.key === "zwiebel")).toEqual({ key: "zwiebel", name: "Zwiebeln", listName: "Zwiebeln" });
    }
    const other = dueItems(items, c, "2026-12-02", { choices: no("no", "Penny"), store: "Aldi" });
    expect(other.map((i) => i.key)).toEqual(["milch"]);
    const yes = [{ item: "Zwiebeln", store: "Aldi", product: "Zwiebeln rot", choice: "yes" as const }];
    expect(dueItems(items, c, "2026-12-02", { choices: yes, store: "Aldi" }).map((i) => i.key)).toEqual(["milch"]);
  });
  it("force ignores freshness and misses", () => {
    const c = {
      header: header({ misses: [{ key: "milch", day: "2026-12-01" }] }),
      regular: [row("Zwiebeln rot", "2026-12-01")],
    };
    expect(dueItems(items, c, "2026-12-02", { force: true }).map((i) => i.key)).toEqual(["zwiebel", "milch"]);
  });
});

describe("planStore", () => {
  const penny = chainOf("penny")!;
  const aldi = chainOf("aldi-nord")!;
  const items = wantedOf([{ key: "milch", name: "Milch" }]);
  it("a chain without regular prices never wants any", () => {
    expect(planStore(penny, undefined, items, "2026-12-02")).toEqual({ offers: true, wanted: [] });
  });
  it("fresh offers and nothing due is nothing to do", () => {
    const c = {
      header: header({ fetched: "2026-12-01", week: { from: "2026-11-30", until: "2026-12-05" } }),
      regular: [row("Milch", "2026-12-01")],
    };
    expect(planStore(aldi, c, items, "2026-12-02")).toEqual({ offers: false, wanted: [] });
    expect(planStore(aldi, c, items, "2026-12-02", { force: true }).offers).toBe(true);
  });
  it('"Fetch again" asks an item of a chain with one request per item at most once a day (REWE, owner 08.12.2026)', () => {
    const rewe = chainOf("rewe")!;
    const three = wantedOf([
      { key: "milch", name: "Milch" },
      { key: "zwiebel", name: "Zwiebeln" },
      { key: "butter", name: "Butter" },
    ]);
    // Milch has a price of today, Zwiebeln a miss of today, Butter a price of yesterday.
    const c = {
      header: header({ chain: "rewe", misses: [{ key: "zwiebel", day: "2026-12-02" }] }),
      regular: [row("Milch", "2026-12-02"), row("Butter", "2026-12-01")],
    };
    const keys = (chain: typeof rewe) =>
      planStore(chain, c, three, "2026-12-02", { force: true }).wanted.map((i) => i.key);
    expect(keys(rewe)).toEqual(["butter"]);
    // A chain that reads pages is not limited: "Fetch again" asks every item anew.
    expect(keys(aldi)).toEqual(["milch", "zwiebel", "butter"]);
    // Without "Fetch again" nothing is due: the prices are fresh and the miss is remembered.
    expect(planStore(rewe, c, three, "2026-12-02").wanted).toEqual([]);
  });
  it('"Fetch again" at REWE: only what today answered for the item counts as asked', () => {
    const rewe = chainOf("rewe")!;
    const two = wantedOf([
      { key: "milch", name: "Milch" },
      { key: "zwiebel", name: "Zwiebeln" },
    ]);
    const keys = (c: { header: CatalogHeader; regular: RegularRow[] }, more = {}) =>
      planStore(rewe, c, two, "2026-12-02", { force: true, ...more }).wanted.map((i) => i.key);
    // A row of today for another product and a miss of today for another key leave both items to be asked.
    const other = {
      header: header({ chain: "rewe", misses: [{ key: "butter", day: "2026-12-02" }] }),
      regular: [row("Spülmittel", "2026-12-02")],
    };
    expect(keys(other)).toEqual(["milch", "zwiebel"]);
    // A product of today the Stores note refuses still counts: the search would only bring it back.
    const refused = { header: header({ chain: "rewe" }), regular: [row("Milch", "2026-12-02")] };
    const no = [{ item: "Milch", store: "REWE", product: "Milch", choice: "no" as const }];
    expect(keys(refused, { choices: no, store: "REWE" })).toEqual(["zwiebel"]);
  });
});
