// A used store row of an unknown chain whose name is a prototype key ("Constructor" becomes the ref id `constructor`) must not reach an inherited
// member of a plain object: the notes' maps are read by own keys only (#635; SECURITY.md: note content is untrusted). Self-written data.
import { describe, expect, it } from "vitest";
import { barModel } from "../src/fetchBar";
import { chainTargets } from "../src/chainUse";
import { headersOf } from "../src/fetchMerge";
import { fetchedRows } from "../src/fetchedRows";
import { planSources } from "../src/shopPlanSources";
import { recordSearch, searchesFor } from "../src/searchState";
import { ownValue, setOwn } from "../src/ownKeys";
import { planInput, runPlan } from "../src/shopPlanItems";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";

const TODAY = "2026-12-02";
const NAMES = ["Constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"];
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
  it("the plan input and the plan run through (with a prices note present)", () => {
    const input = planInput(LIST, text, { catalogs: { penny: pennyNote() }, today: TODAY });
    expect(input.sources?.chains.length).toBeGreaterThan(0);
    const ids = input.stores.map((s) => s.id);
    expect(ids).toContain("penny");
    expect(() => runPlan(input, { mode: "cheapest", today: TODAY } as never)).not.toThrow();
  });
  it("the bar and the targets read no inherited header", () => {
    const catalogs = { penny: pennyNote() };
    expect(() => barModel(text, catalogs, TODAY)).not.toThrow();
    expect(() => chainTargets(text, headersOf(catalogs), TODAY)).not.toThrow();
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
    const ref = { id, name: "X" };
    const src = planSources({ chains: new Map([[id, ref]]), catalogs: {}, headers: {}, targets: [], today: TODAY });
    expect(src.chains.find((c) => c.id === id)).toBeDefined();
  });
  it("a damaged or readable state of the id __proto__ stays an own entry", () => {
    const out = fetchedRows({
      items: [],
      stores: [{ id: "__proto__", name: "X" }],
      catalogs: { ["__proto__"]: "" },
      choices: [],
      hand: [],
      today: TODAY,
    });
    expect(Object.getPrototypeOf(out.stores)).toBe(Object.prototype);
  });
  it("setOwn and ownValue keep __proto__ off the prototype", () => {
    const o: Record<string, number> = {};
    setOwn(o, "__proto__", 1);
    expect(Object.getPrototypeOf(o)).toBe(Object.prototype);
    expect(ownValue(o, "__proto__")).toBe(1);
    expect(ownValue(o, "constructor")).toBeUndefined();
  });
  it("a search record keeps a state under a prototype id and reads none for an absent one", () => {
    const rec = recordSearch(
      undefined,
      { lat: 50, lng: 7 },
      10,
      [{ id: "constructor", status: "failed" } as never],
      "2026-12-02",
    );
    expect(Object.getPrototypeOf(rec.chains)).toBe(Object.prototype);
    expect(searchesFor(undefined, { lat: 50, lng: 7 }, 10)).toEqual({});
  });
});
