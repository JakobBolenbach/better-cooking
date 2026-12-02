import { describe, expect, it } from "vitest";
import { chainOf } from "../src/chains";
import {
  dueItems,
  freshWindow,
  newWeekSince,
  offersFresh,
  pausedUntil,
  planStore,
  targetOf,
  wantedOf,
} from "../src/fetchPlan";
import { parseCatalog, type CatalogHeader, type RegularRow } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { parseStoresNote } from "../src/storesNote";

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
const store = (text: string) => parseStoresNote(text).stores[0];

describe("targetOf", () => {
  it("has nothing for a store without a chain", () => {
    expect(targetOf(store("## Lidl\n- Place: Berlin\n"))).toBeUndefined();
  });
  it("Aldi Nord needs no market", () => {
    const t = targetOf(store("## Aldi\n- Chain: aldi-nord\n"));
    expect(t).toMatchObject({ kind: "ready", market: null });
  });
  it("a chain written as a person would (case, space) is the chain; 'aldi' alone and an unbuilt chain are unknown", () => {
    expect(targetOf(store("## A\n- Chain: Aldi Nord\n"))).toMatchObject({ kind: "ready", market: null });
    expect(targetOf(store("## P\n- Chain: PENNY\n"))).toMatchObject({ kind: "noMarket" });
    expect(targetOf(store("## A\n- Chain: aldi\n"))).toEqual({ kind: "unknown", slug: "aldi" });
    expect(targetOf(store("## R\n- Chain: rewe\n"))).toEqual({ kind: "unknown", slug: "rewe" });
  });
  it("a chain that needs a market without one is noMarket, with one it is ready with id, label and region", () => {
    expect(targetOf(store("## Penny\n- Chain: penny\n"))).toMatchObject({ kind: "noMarket" });
    const t = targetOf(
      store("## Penny\n- Chain: penny\n- Market: 12345 · Penny, Hauptstr. 1, 50667 Köln\n- Region: 3321\n"),
    );
    expect(t).toMatchObject({
      kind: "ready",
      market: { chain: "penny", id: "12345", label: "Penny, Hauptstr. 1, 50667 Köln", region: "3321" },
    });
  });
  it("a Penny market whose label has no postcode is noPostcode (not ready); a postcode in the label makes it ready", () => {
    const text = "## Penny\n- Chain: penny\n- Market: 12345 · Penny, Weg 9, Köln\n- Region: 3321\n";
    expect(targetOf(store(text))).toMatchObject({ kind: "noPostcode" });
    expect(targetOf(store(text.replace("Weg 9, Köln", "Weg 9, 50667 Köln")))).toMatchObject({
      kind: "ready",
    });
    // a label that ends in a postcode without a town (the list gave none) is ready too
    expect(targetOf(store(text.replace("Weg 9, Köln", "Weg 9, 50667")))).toMatchObject({ kind: "ready" });
    // a chain that needs no region check is ready without a postcode in the label
    expect(targetOf(store("## Globus\n- Chain: globus\n- Market: rie/bochum · Globus Bochum\n"))).toMatchObject({
      kind: "ready",
    });
  });
  it("a Globus market id `<code>/<slug>` is kept whole (note line and prices note)", () => {
    const t = targetOf(store("## Globus\n- Chain: globus\n- Market: rie/bochum · Globus Bochum, 44801 Bochum\n"));
    expect(t).toMatchObject({ kind: "ready", market: { id: "rie/bochum", label: "Globus Bochum, 44801 Bochum" } });
    const note = formatCatalog(
      { header: { chain: "globus", market: "rie/bochum", sources: [], misses: [] }, offers: [], regular: [] },
      "Globus",
      "en",
    );
    expect(parseCatalog(note)).toMatchObject({ ok: true, catalog: { header: { market: "rie/bochum" } } });
  });
  it("an unknown chain is unknown", () => {
    expect(targetOf(store("## Rewe\n- Chain: rewe\n"))).toEqual({ kind: "unknown", slug: "rewe" });
  });
});

describe("offers are fresh per offer week", () => {
  // 2026-12-02 is a Wednesday.
  const week = { from: "2026-11-30", until: "2026-12-05" };
  it("fresh when fetched inside the current week", () => {
    expect(offersFresh(header({ fetched: "2026-12-01T08:00", week }), "2026-12-02")).toBe(true);
  });
  it("a Sunday is not stale before the week changes (a week that ends Saturday runs to Sunday)", () => {
    expect(offersFresh(header({ fetched: "2026-12-01", week }), "2026-12-06")).toBe(true);
    expect(offersFresh(header({ fetched: "2026-12-01", week }), "2026-12-07")).toBe(false);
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
    expect(newWeekSince(header({ week }), "2026-12-07")).toBe("2026-12-07");
    expect(newWeekSince(header({ week }), "2026-12-02")).toBeUndefined();
    expect(newWeekSince(header(), "2026-12-07")).toBeUndefined();
  });
});

describe("pause after a refusal", () => {
  it("blocked and changed pause for 7 days from the attempt", () => {
    const h = (result: "blocked" | "changed" | "ok" | "offline") => header({ attempt: { day: "2026-12-01", result } });
    expect(pausedUntil(h("blocked"), "2026-12-02")).toBe("2026-12-08");
    expect(pausedUntil(h("changed"), "2026-12-07")).toBe("2026-12-08");
    expect(pausedUntil(h("changed"), "2026-12-08")).toBeUndefined();
    expect(pausedUntil(h("ok"), "2026-12-02")).toBeUndefined();
    expect(pausedUntil(h("offline"), "2026-12-02")).toBeUndefined();
    expect(pausedUntil(undefined, "2026-12-02")).toBeUndefined();
  });
});

describe("regular prices that are due", () => {
  const items = wantedOf([
    { key: "zwiebeln", name: "Zwiebeln" },
    { key: "milch", name: "Milch", unit: "ml" },
    { key: "zwiebeln", name: "Zwiebeln" },
  ]);
  it("takes each key once", () => {
    expect(items.map((i) => i.key)).toEqual(["zwiebeln", "milch"]);
  });
  it("everything is due without a note", () => {
    expect(dueItems(items, undefined, "2026-12-02").map((i) => i.key)).toEqual(["zwiebeln", "milch"]);
  });
  it("a fresh regular row for the item makes it not due", () => {
    const c = { header: header(), regular: [row("Zwiebeln rot", "2026-11-20")] };
    expect(dueItems(items, c, "2026-12-02").map((i) => i.key)).toEqual(["milch"]);
  });
  it("a row older than 30 days is due again, and its page is read first", () => {
    const c = { header: header(), regular: [row("Zwiebeln rot", "2026-10-20")] };
    const due = dueItems(items, c, "2026-12-02");
    expect(due[0]).toMatchObject({ key: "zwiebeln", pages: ["/p/zwiebeln-rot"] });
  });
  it("an earlier row never makes an item fresh and gives no page", () => {
    const c = { header: header(), regular: [row("Zwiebeln rot", "2026-12-01", { kind: "earlier", page: "" })] };
    const due = dueItems(items, c, "2026-12-02");
    expect(due.map((i) => i.key)).toContain("zwiebeln");
    expect(due.find((i) => i.key === "zwiebeln")?.pages).toBeUndefined();
  });
  it("a row of a product that does not fit the item is no row of it", () => {
    const c = { header: header(), regular: [row("Röstzwiebeln", "2026-12-01")] };
    expect(dueItems(items, c, "2026-12-02").map((i) => i.key)).toContain("zwiebeln");
  });
  it("a miss of the last 30 days is not asked again; an older one is", () => {
    const miss = (day: string) => ({ header: header({ misses: [{ key: "milch", day }] }), regular: [] });
    expect(dueItems(items, miss("2026-11-20"), "2026-12-02").map((i) => i.key)).toEqual(["zwiebeln"]);
    expect(dueItems(items, miss("2026-10-20"), "2026-12-02").map((i) => i.key)).toEqual(["zwiebeln", "milch"]);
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
      expect(due.find((i) => i.key === "zwiebeln")).toEqual({ key: "zwiebeln", name: "Zwiebeln" });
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
    expect(dueItems(items, c, "2026-12-02", { force: true }).map((i) => i.key)).toEqual(["zwiebeln", "milch"]);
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
});
