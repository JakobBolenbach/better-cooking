// Reference prices (#337, ADR 0012 D9): regular prices of any fetched chain for items no chain of the plan prices.
import { describe, expect, it } from "vitest";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { planInput, runPlan } from "../src/shopPlanItems";
import { resolveSettings } from "../src/shopPrices";
import { referenceFor, REFERENCE_CHAINS, referenceStoreId } from "../src/shopReference";

const reg = (product: string, price: number, amount: string, id = product): PriceCatalog["regular"][number] => ({
  product,
  brand: "",
  price,
  amount,
  unitPrice: "",
  seen: "2026-12-01",
  kind: "regular",
  id,
  page: "",
});
const offer = (product: string, price: number, amount: string): PriceCatalog["offers"][number] => ({
  product,
  brand: "",
  price,
  amount,
  from: "2026-11-30",
  until: "2026-12-06",
  unitPrice: "",
  id: product,
});
const cat = (
  chain: string,
  name: string,
  regular: PriceCatalog["regular"],
  offers: PriceCatalog["offers"] = [],
): string =>
  formatCatalog(
    {
      header: {
        chain,
        format: "chain",
        fetched: "2026-12-01T10:00",
        week: { from: "2026-11-30", until: "2026-12-06" },
        sources: [],
        misses: [],
      },
      offers,
      regular,
    },
    name,
    "en",
  );
const TODAY = "2026-12-02";
const LIST = "# List\n\n- [ ] 1 l Milch\n- [ ] 500 g Mehl\n- [ ] 1 Kokosnuss\n";
const input = (catalogs: Record<string, string>) => planInput(LIST, "# Stores\n", { catalogs, today: TODAY });
const settings = resolveSettings();

describe("reference sources", () => {
  it("are the regular rows of the fetched chains in the order Aldi Nord, Globus, Fristo", () => {
    expect(REFERENCE_CHAINS.map((c) => c.id)).toEqual(["aldi-nord", "globus", "fristo"]);
    const i = input({
      fristo: cat("fristo", "Fristo", [reg("Vollmilch", 1.3, "1 l")]),
      "aldi-nord": cat("aldi-nord", "Aldi Nord", [reg("Vollmilch", 1.15, "1 l")]),
    });
    expect(i.reference?.map((s) => s.id)).toEqual(["aldi-nord", "fristo"]);
    expect(i.reference?.[0].rows[0]).toMatchObject({ price: 1.15, store: referenceStoreId("aldi-nord") });
  });
  it("leave out offers: an offer is no price one can count on", () => {
    const i = input({ "aldi-nord": cat("aldi-nord", "Aldi Nord", [], [offer("Vollmilch", 0.99, "1 l")]) });
    expect(i.reference).toEqual([]);
  });
  it("keep substitute rows, but a real price of a later chain wins over a substitute of an earlier one", () => {
    const list = "# List\n\n- [ ] 500 g Magerquark\n";
    const i = planInput(list, "# Stores\n", {
      catalogs: {
        "aldi-nord": cat("aldi-nord", "Aldi Nord", [reg("Speisequark Magerstufe", 0.99, "500 g", "sq")]),
        globus: cat("globus", "Globus", [reg("Magerquark", 1.19, "500 g", "mq")]),
      },
      today: TODAY,
    });
    expect(i.reference?.map((s) => s.id)).toEqual(["aldi-nord", "globus"]);
    const r = referenceFor(i.items[0], i.reference ?? [], settings, TODAY);
    expect(r?.chain).toBe("Globus");
    expect(r?.line.substitute).toBeUndefined();
  });
  it("price a plain item by a variant row as a marked estimate when no real row exists", () => {
    const list = "# List\n\n- [ ] 2 Zwiebel\n";
    const i = planInput(list, "# Stores\n", {
      catalogs: { "aldi-nord": cat("aldi-nord", "Aldi Nord", [reg("Zwiebeln Rot", 1.49, "500 g", "zr")]) },
      today: TODAY,
    });
    const r = referenceFor(i.items[0], i.reference ?? [], settings, TODAY);
    expect(r?.chain).toBe("Aldi Nord");
    expect(r?.line).toMatchObject({ substitute: true, product: "Zwiebeln Rot" });
  });
  it("take a substitute of one chain before an ai-no row of another, and a real row anywhere before both", () => {
    const list = "# List\n\n- [ ] 2 Zwiebel\n";
    const stores =
      "# Stores\n\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Zwiebel | Globus | Zwiebeln | ai-no |\n";
    const aldi = cat("aldi-nord", "Aldi Nord", [reg("Zwiebeln Rot", 1.49, "500 g", "zr")]);
    const globus = cat("globus", "Globus", [reg("Zwiebeln", 1.19, "1 kg", "z")]);
    const i = planInput(list, stores, { catalogs: { "aldi-nord": aldi, globus }, today: TODAY });
    const r = referenceFor(i.items[0], i.reference ?? [], settings, TODAY);
    expect(r?.chain).toBe("Aldi Nord");
    expect(r?.line.substitute).toBe(true);
    const j = planInput(list, "# Stores\n", { catalogs: { "aldi-nord": aldi, globus }, today: TODAY });
    const real = referenceFor(j.items[0], j.reference ?? [], settings, TODAY);
    expect(real?.chain).toBe("Globus");
    expect(real?.line.substitute).toBeUndefined();
  });
  it("let a real reference row win over a variant row of the same chain", () => {
    const list = "# List\n\n- [ ] 2 Zwiebel\n";
    const i = planInput(list, "# Stores\n", {
      catalogs: {
        "aldi-nord": cat("aldi-nord", "Aldi Nord", [
          reg("Zwiebeln Rot", 1.49, "500 g", "zr"),
          reg("Zwiebeln", 1.19, "1 kg", "z"),
        ]),
      },
      today: TODAY,
    });
    const r = referenceFor(i.items[0], i.reference ?? [], settings, TODAY);
    expect(r?.line.substitute).toBeUndefined();
    expect(r?.line.product).toBe("Zwiebeln");
  });
  it("are empty without any chain note", () => {
    expect(input({}).reference).toEqual([]);
  });
});

describe("a reference price for an item", () => {
  const i = input({
    "aldi-nord": cat("aldi-nord", "Aldi Nord", [reg("Vollmilch", 1.15, "1 l"), reg("Weizenmehl", 0.89, "1 kg")]),
    globus: cat("globus", "Globus", [reg("Weizenmehl", 0.79, "1 kg"), reg("Kokosnuss", 1.99, "1")]),
  });
  const find = (key: string) => i.items.find((it) => it.key === key)!;
  it("comes from the first chain of the order that prices the item, not the cheapest", () => {
    const r = referenceFor(find("mehl"), i.reference ?? [], settings, TODAY);
    expect(r?.chain).toBe("Aldi Nord");
    expect(r?.line.price).toBe(0.89);
  });
  it("falls back to the next chain when the first has no price", () => {
    const r = referenceFor(find("kokosnuss"), i.reference ?? [], settings, TODAY);
    expect(r?.chain).toBe("Globus");
  });
  it("is null when no chain prices the item, never a price of 0", () => {
    const j = input({ "aldi-nord": cat("aldi-nord", "Aldi Nord", [reg("Vollmilch", 1.15, "1 l")]) });
    const mehl = j.items.find((it) => it.key === "mehl")!;
    expect(referenceFor(mehl, j.reference ?? [], settings, TODAY)).toBeNull();
  });
  it("prices the amount the item needs in packs (500 g against a 1 kg pack is one pack)", () => {
    const r = referenceFor(find("mehl"), i.reference ?? [], settings, TODAY);
    expect(r?.line).toMatchObject({ pack: "1 kg", packs: 1 });
  });
});

describe("the plan keeps the item missing", () => {
  it("a reference price does not count for coverage: the item is missing from the plan", () => {
    const i = input({ "aldi-nord": cat("aldi-nord", "Aldi Nord", [reg("Vollmilch", 1.15, "1 l")]) });
    const r = runPlan(i, { today: TODAY, mode: "atMost" });
    expect(r.best?.missing.map((m) => m.key)).toEqual(["milch", "mehl", "kokosnuss"]);
    expect(r.best?.priceSum).toBe(0);
    expect(i.stores).toEqual([]);
  });
});
