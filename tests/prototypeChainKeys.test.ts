// A used store row of an unknown chain whose name is a prototype key ("Constructor" becomes the ref id `constructor`) must not reach an inherited
// member of a plain object: the notes' maps are read by own keys only (#635; SECURITY.md: note content is untrusted). Self-written data.
import { describe, expect, it } from "vitest";
import { barModel } from "../src/fetchBar";
import { chainTargets } from "../src/chainUse";
import { headersOf } from "../src/fetchMerge";
import { fetchedRows } from "../src/fetchedRows";
import { planSources } from "../src/shopPlanSources";
import { recordRegions, recordSearch, searchesFor } from "../src/searchState";
import { dict, ownValue } from "../src/ownKeys";
import { planInput, runPlan } from "../src/shopPlanItems";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";

const TODAY = "2026-12-02";
// Reachable names: the id of a chain is its name folded to lower case without marks, so only "constructor" is a prototype member.
const NAMES = ["Constructor", "CONSTRUCTOR", "constructor!"];
const stores = (name: string): string =>
  `# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| ${name} | X | | | | ja |\n| Penny | Penny | | | | yes |\n`;
const pennyNote = (): string => {
  const catalog: PriceCatalog = {
    header: {
      chain: "penny",
      format: "chain",
      fetched: "2026-12-01T10:00",
      week: { from: "2026-11-30", until: "2026-12-06" },
      sources: [],
      misses: [],
    },
    offers: [],
    regular: [
      {
        product: "Vollmilch",
        brand: "",
        price: 1,
        amount: "1 l",
        unitPrice: "",
        seen: "2026-12-01",
        kind: "regular",
        id: "r1",
        page: "/p/1",
      },
    ],
  };
  return formatCatalog(catalog, "Penny", "en");
};
const LIST = "# List\n\n- [ ] 1 l Milch\n";

describe.each(NAMES)("a used store row of the chain %s", (name) => {
  const text = stores(name);
  it("is a candidate without a note, and the plan runs", () => {
    const input = planInput(LIST, text, { catalogs: { penny: pennyNote() }, today: TODAY });
    const ids = input.stores.map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining(["penny", "constructor"]));
    expect(input.fetched).toEqual({ penny: { state: "ok" } });
    expect(Object.keys(input.fetched)).not.toContain("constructor");
    const mine = input.sources?.chains.find((c) => c.id === "constructor");
    expect(mine).toBeDefined();
    const result = runPlan(input, { mode: "atMost", storeCount: 2, today: TODAY });
    expect(result).toBeDefined();
  });
  it("the bar and the targets read no inherited header", () => {
    const catalogs = { penny: pennyNote() };
    expect(barModel(text, catalogs, TODAY).withChain).toBe(2);
    expect(chainTargets(text, headersOf(catalogs), TODAY).map((t) => t.id)).toEqual(
      expect.arrayContaining(["penny", "constructor"]),
    );
  });
});

describe("maps keyed by an id that is a prototype member", () => {
  const KEYS = ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"];
  it.each(KEYS)("fetchedRows and planSources take %s as a store without a note", (id) => {
    const out = fetchedRows({
      items: [],
      stores: [{ id, name: "X" }],
      catalogs: {},
      choices: [],
      hand: [],
      today: TODAY,
    });
    expect(Object.keys(out.stores)).toEqual([]);
    const src = planSources({
      chains: new Map([[id, { id, name: "X" }]]),
      catalogs: {},
      headers: {},
      targets: [],
      today: TODAY,
    });
    expect(src.chains.find((c) => c.id === id)).toBeDefined();
  });
  it("a readable note of the store __proto__ is an own entry of the result", () => {
    const out = fetchedRows({
      items: [],
      stores: [{ id: "__proto__", name: "X" }],
      catalogs: { ["__proto__"]: pennyNote() },
      choices: [],
      hand: [],
      today: TODAY,
    });
    expect(Object.keys(out.stores)).toEqual(["__proto__"]);
    expect(Object.getPrototypeOf(out.stores)).toBeNull();
  });
  it("dict and ownValue keep __proto__ and constructor ordinary", () => {
    const o = dict([["__proto__", 1]]);
    expect(Object.keys(o)).toEqual(["__proto__"]);
    expect(ownValue(o, "__proto__")).toBe(1);
    expect(ownValue(o, "constructor")).toBeUndefined();
    expect(ownValue({}, "constructor")).toBeUndefined();
  });
  it("headersOf keeps a header of the chain __proto__ as an own entry", () => {
    const h = headersOf({ ["__proto__"]: pennyNote() });
    expect(Object.keys(h)).toEqual(["__proto__"]);
  });
  it("a search record keeps a state under a prototype id, run after run", () => {
    const home = { lat: 50, lng: 7 };
    const one = recordSearch(
      undefined,
      home,
      10,
      [{ id: "__proto__", status: "failed", incomplete: false }],
      "2026-12-02",
    );
    expect(Object.keys(one.chains)).toEqual(["__proto__"]);
    const two = recordSearch(one, home, 10, [{ id: "constructor", status: "failed", incomplete: false }], "2026-12-03");
    // Read back, a stored state keeps only the ids of real chains (#633): "__proto__" from the first run is dropped, never set as a prototype.
    expect(Object.keys(two.chains)).toEqual(["constructor"]);
    expect(Object.getPrototypeOf(two.chains)).toBeNull();
    // A later read accepts only real chain ids, so neither id comes back as a search state, and nothing is inherited.
    expect(searchesFor(two, home, 10)).toEqual({});
    expect(Object.getPrototypeOf(searchesFor(two, home, 10))).toBeNull();
    const regions = recordRegions(two, home, 10, { ["__proto__"]: [{ id: "1", region: "r" }] }, "2026-12-03");
    expect(Object.keys(regions.regions ?? {})).toEqual(["__proto__"]);
  });
});
