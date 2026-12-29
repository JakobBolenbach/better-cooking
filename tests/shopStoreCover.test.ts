// How many of the stores the user uses have prices for the list right now, and why the others do not (#719). Self-written data.
import { afterAll, describe, expect, it } from "vitest";
import { coverText, storeCover, stepperTop, type CoverInput, type CoverWhy } from "../src/shopStoreCover";
import { setLanguage } from "../src/i18n";
import { planShopping } from "../src/shopPlan";
import { planInput } from "../src/shopPlanItems";
import type { ChainSources } from "../src/shopPlanSources";
import type { ShopStore } from "../src/shopPlanTypes";
import type { PriceRow } from "../src/shopPrices";
import { formatCatalog } from "../src/priceCatalogWrite";

const TODAY = "2026-12-14";
const store = (name: string, extra: Partial<ShopStore> = {}): ShopStore => ({ id: name.toLowerCase(), name, ...extra });
const chain = (name: string) => store(name, { chain: name.toLowerCase() });
const row = (s: string, extra: Partial<PriceRow> = {}): PriceRow => ({
  item: "milch",
  store: s,
  price: 1,
  amount: "1",
  ...extra,
});
const source = (id: string, extra: Partial<ChainSources> = {}): ChainSources => ({
  id,
  name: id,
  fetch: "ready",
  regular: "none",
  earlier: false,
  ...extra,
});
type Extra = Partial<Omit<CoverInput, "view" | "sources">> & {
  priced?: string[];
  offerOnly?: string[];
  sources?: ChainSources[];
  visited?: CoverInput["view"]["stores"];
  pins?: Record<number, string>;
};
const cover = (
  stores: ShopStore[],
  { priced = [], offerOnly = [], sources = [], visited, pins, ...extra }: Extra = {},
) =>
  storeCover({
    stores,
    prices: [],
    today: TODAY,
    sources: { chains: sources },
    view: { stores: visited ?? [], pins: pins ?? {}, search: { priced, offerOnly } },
    ...extra,
  });
const why = (stores: ShopStore[], extra: Extra = {}) => cover(stores, extra).without.map((w) => w.why);

describe("storeCover", () => {
  it("counts the stores that price the list, with no reason when all do", () => {
    const c = cover([store("A"), store("B")], { priced: ["a", "b"] });
    expect(c).toEqual({ total: 2, priced: 2, without: [] });
  });

  it("says offers ended for a hand store with prices of the past, and from when a later offer starts", () => {
    expect(why([store("A")], { prices: [row("a", { from: "2026-12-01", until: "2026-12-06" })] })).toEqual(["ended"]);
    const later = [row("a", { from: "2026-12-28" }), row("a", { from: "2026-12-21" })];
    expect(cover([store("A")], { prices: later }).without).toEqual([
      { why: "coming", from: "2026-12-21", names: ["A"] },
    ]);
  });

  it("takes the state of a chain from what the plan read", () => {
    const says = (extra: Partial<ChainSources>) => why([chain("Penny")], { sources: [source("penny", extra)] });
    expect(says({ noNote: true })).toEqual(["notFetched"]);
    expect(says({ damaged: true })).toEqual(["damaged"]);
    expect(says({ foreign: true })).toEqual(["damaged"]);
    expect(says({ fetch: "blocked", noNote: true })).toEqual(["blocked"]);
    expect(says({ paused: "2026-12-20", stock: { state: "empty" } })).toEqual(["paused"]);
    expect(says({ paused: "2026-12-20", stock: { state: "ended" } })).toEqual(["ended"]);
    expect(says({ stock: { state: "ended" } })).toEqual(["ended"]);
    expect(says({ stock: { state: "coming", from: "2026-12-21" } })).toEqual(["coming"]);
    expect(says({ stock: { state: "current" } })).toEqual(["noMatch"]);
    expect(says({ stock: { state: "empty" } })).toEqual(["noMatch"]);
  });

  it("says nothing fetched for a chain without a note, nothing entered for a hand store", () => {
    const c = cover([chain("Penny"), store("Markt")], { sources: [source("penny", { noNote: true })] });
    expect(c.without).toEqual([
      { why: "notFetched", names: ["Penny"] },
      { why: "noPrices", names: ["Markt"] },
    ]);
  });

  it("calls a chain with nothing for the list the same, a drinks store or not", () => {
    const current = [row("fristo", { item: "cola" }), row("penny", { item: "cola" })];
    expect(cover([chain("Fristo"), chain("Penny")], { prices: current }).without).toEqual([
      { why: "noMatch", names: ["Fristo", "Penny"] },
    ]);
  });

  it("knows offers without a comparison price", () => {
    expect(why([store("A")], { offerOnly: ["a"] })).toEqual(["offersOnly"]);
  });

  it("never says a store chosen by hand that the plan visits has no prices", () => {
    const visit = (name: string, lines: number) =>
      ({
        name,
        nothingToBuy: false,
        sum: lines,
        lines: Array.from({ length: lines }, () => ({})),
      }) as CoverInput["view"]["stores"][number];
    const stores = [store("A"), store("B"), store("C")];
    // B is bought at by hand with a price the plan's choice of stores does not count; C has no price for the chosen item.
    const c = cover(stores, {
      priced: ["a"],
      offerOnly: ["b"],
      visited: [visit("A", 1), visit("B", 1), visit("C", 0)],
      pins: { 1: "B", 2: "C" },
    });
    expect(c).toEqual({ total: 2, priced: 2, without: [] });
  });

  it("leaves out a chain that is a candidate only without being used, unless it has prices", () => {
    const stores = [store("A"), chain("Aldi")];
    expect(cover(stores, { priced: ["a"], outOfUse: ["aldi"] })).toEqual({ total: 1, priced: 1, without: [] });
    expect(cover(stores, { priced: ["a", "aldi"], outOfUse: ["aldi"] }).total).toBe(2);
  });
});

describe("the upper end of the maximum of stores", () => {
  it("is the number of stores in use, or of those the plan can visit where that is more", () => {
    const stores = [store("A"), store("B"), chain("Aldi")];
    expect(stepperTop(stores, ["aldi"], 1)).toBe(2);
    expect(stepperTop(stores, ["aldi"], 3)).toBe(3);
    expect(stepperTop(stores, undefined, undefined)).toBe(3);
  });

  it("is told by the plan's input which chains are candidates without being used", () => {
    const input = planInput("- [ ] Milch\n", "# Stores\n\n## Markt\n", {
      catalogs: {},
      today: TODAY,
      searches: { "aldi-nord": "failed" },
    });
    expect(input.stores.map((s) => s.name)).toEqual(["Markt", "Aldi Nord"]);
    expect(input.outOfUse).toEqual([input.stores[1].id]);
  });
});

describe("what the plan read says about a chain's note", () => {
  const note = (from: string, until: string) =>
    formatCatalog(
      {
        header: { chain: "penny", fetched: "2026-12-01T10:00", week: { from, until }, sources: [], misses: [] },
        offers: [{ product: "Cola", id: "1", brand: "", price: 1, amount: "1 l", unitPrice: "", from, until }],
        regular: [],
      },
      "Penny",
      "en",
    );
  const stores =
    "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny | | | | yes |\n";
  const stock = (text: string) =>
    planInput("- [ ] Milch\n", stores, { catalogs: { penny: text }, today: TODAY }).sources?.chains[0].stock;

  it("names offers that ended, that run and that start later", () => {
    expect(stock(note("2026-12-01", "2026-12-06"))).toEqual({ state: "ended" });
    expect(stock(note("2026-12-14", "2026-12-19"))).toEqual({ state: "current" });
    expect(stock(note("2026-12-21", "2026-12-26"))).toEqual({ state: "coming", from: "2026-12-21" });
  });
});

describe("the planner says which stores price the list", () => {
  const plan = (rows: PriceRow[], pin?: string) =>
    planShopping(
      [
        { key: "milch", name: "Milch" },
        { key: "brot", name: "Brot", ...(pin ? { pin } : {}) },
      ],
      [store("A"), store("B")],
      rows,
      { today: TODAY, mode: "atMost" },
    );

  it("lists the priced stores apart from a store chosen by hand without a price", () => {
    const r = plan([row("a")], "B");
    expect(r.priced).toEqual(["a"]);
    expect(r.offerOnly).toEqual([]);
  });

  it("names a store whose only price is an offer that cannot be compared", () => {
    const r = plan([row("a", { item: "brot" }), row("b", { from: "2026-12-14", until: "2026-12-19" })]);
    expect(r.priced).toEqual(["a"]);
    expect(r.offerOnly).toEqual(["b"]);
  });
});

describe("the sentences under the maximum (#732)", () => {
  const WHYS: [CoverWhy, string, string][] = [
    ["ended", "Bei Penny und Lidl sind die Angebote vorbei.", "The offers at Penny and Lidl have ended."],
    ["coming", "Bei Penny und Lidl gibt es neue Angebote ab 04.01.", "New offers at Penny and Lidl start on 4 Jan."],
    [
      "notFetched",
      "Für Penny und Lidl sind noch keine Preise geholt.",
      "No prices are fetched for Penny and Lidl yet.",
    ],
    [
      "noPrices",
      "Für Penny und Lidl sind noch keine Preise eingetragen.",
      "No prices are entered for Penny and Lidl yet.",
    ],
    [
      "offersOnly",
      "Bei Penny und Lidl gibt es nur Angebote ohne Vergleichspreis.",
      "There are only offers without a comparison price at Penny and Lidl.",
    ],
    [
      "damaged",
      "Die Preisnotizen von Penny und Lidl sind nicht lesbar.",
      "The price notes of Penny and Lidl can't be read.",
    ],
    ["blocked", "Bei Penny und Lidl geht der Abruf hier nicht.", "Fetching does not work here for Penny and Lidl."],
    ["paused", "Für Penny und Lidl ist der Abruf pausiert.", "Fetching is paused for Penny and Lidl."],
    [
      "noMatch",
      "Bei Penny und Lidl gibt es nichts von deiner Liste.",
      "There is nothing from your list at Penny and Lidl.",
    ],
  ];
  const say = (why: CoverWhy, names: string[], lang: "de" | "en"): string => {
    setLanguage(lang);
    const from = why === "coming" ? { from: "2027-01-04" } : {};
    const text = coverText({ total: 3, priced: 1, without: [{ why, names, ...from }] });
    return text.slice(text.indexOf(".") + 2);
  };
  afterAll(() => setLanguage("en"));

  it.each(WHYS)("says %s as a plain sentence in both languages", (why, de, en) => {
    expect(say(why, ["Penny", "Lidl"], "de")).toBe(de);
    expect(say(why, ["Penny", "Lidl"], "en")).toBe(en);
  });

  it("speaks of one price note for one store", () => {
    expect(say("damaged", ["REWE"], "de")).toBe("Die Preisnotiz von REWE ist nicht lesbar.");
    expect(say("damaged", ["REWE"], "en")).toBe("The price note of REWE can't be read.");
  });

  it("joins three names and puts one sentence after the other", () => {
    setLanguage("de");
    const text = coverText({
      total: 5,
      priced: 1,
      without: [
        { why: "noMatch", names: ["Penny", "Lidl", "Fristo"] },
        { why: "ended", names: ["REWE"] },
      ],
    });
    expect(text).toBe(
      "1 von 5 Läden hat Preise für deine Liste. Bei Penny, Lidl und Fristo gibt es nichts von deiner Liste. Bei REWE sind die Angebote vorbei.",
    );
  });
});
