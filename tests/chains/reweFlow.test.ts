// A REWE price fetch through the whole way: the plan (no offers part, every due item, the items without a price first), the chain's rows, the note the run writes
// (one prices note for the chain, the market in its header, the lower price as an offer of the day), and the next day, when the offer is over.
import { describe, expect, it } from "vitest";
import { rewe } from "../../src/chains/rewe";
import type { Market, WantedItem } from "../../src/chains/types";
import { mergeRun } from "../../src/fetchMerge";
import { dueItems, planStore } from "../../src/fetchPlan";
import { planInput } from "../../src/shopPlanItems";
import { parseCatalog, type PriceCatalog } from "../../src/priceCatalog";
import { formatCatalog } from "../../src/priceCatalogWrite";
import { fakeGet } from "./fakeGet";
import { BUTTER, ZWIEBELN, searchAnswer } from "./reweFixtures";

const MARKET: Market = { chain: "rewe", id: "4300101", label: "REWE Markt, Musterweg 1, 50667 Beispielstadt" };
const path = (term: string) => `/api/stationary-product-search/products?query=${term}&wwIdent=4300101`;
const want = (key: string, name: string): WantedItem => ({ key, name });
const ITEMS = [want("butter", "Butter"), want("zwiebeln", "Zwiebeln")];

async function run(day: string, before: string, answers: Record<string, string>, items = ITEMS) {
  const { get, calls } = fakeGet(answers, "https://www.rewe.de");
  const catalog = before ? (parseCatalog(before) as { ok: true; catalog: PriceCatalog }).catalog : undefined;
  const plan = planStore(rewe, catalog, items, day);
  const regular = plan.wanted.length ? await rewe.fetchRegular!(MARKET, plan.wanted, get, day) : undefined;
  const merged = mergeRun(before, {
    chain: rewe,
    market: MARKET,
    today: day,
    stamp: `${day}T10:00`,
    regular,
    wanted: plan.wanted,
  });
  return { plan, merged, calls, text: formatCatalog(merged.catalog, "REWE", "en") };
}
const read = (text: string): PriceCatalog => {
  const r = parseCatalog(text);
  if (!r.ok) throw new Error(r.problem);
  return r.catalog;
};
const ANSWERS = { [path("Butter")]: searchAnswer(BUTTER), [path("Zwiebeln")]: searchAnswer(ZWIEBELN) };

describe("a REWE run", () => {
  it("has no offers part, only the regular prices of the items", () => {
    const plan = planStore(rewe, undefined, ITEMS, "2026-12-08");
    expect(plan.offers).toBe(false);
    expect(plan.wanted.map((w) => w.key)).toEqual(["butter", "zwiebeln"]);
    expect(planStore(rewe, undefined, ITEMS, "2026-12-08", { force: true }).offers).toBe(false);
  });
  it("writes the regular rows, the lower price as an offer of the day, the market and the fetch time", async () => {
    const { merged, text, calls } = await run("2026-12-08", "", ANSWERS);
    expect(calls).toHaveLength(2);
    expect(merged.result).toBe("ok");
    const c = read(text);
    expect(c.header).toMatchObject({ chain: "rewe", market: MARKET.id, parser: "rewe@1", fetched: "2026-12-08T10:00" });
    const butter = c.regular.find((r) => r.product === "Probe Butter mild gesäuert 250g")!;
    expect(butter).toMatchObject({ price: 2.99, kind: "regular", seen: "2026-12-08" });
    expect(c.offers).toHaveLength(1);
    expect(c.offers[0]).toMatchObject({
      product: "Probe Butter mild gesäuert 250g",
      price: 1.11,
      from: "2026-12-08",
      until: "2026-12-08",
    });
  });
  it("is nothing due on the same day for items that now have a price, and a miss is remembered", async () => {
    const first = await run("2026-12-08", "", { ...ANSWERS, [path("Kardamom")]: searchAnswer(BUTTER) }, [
      ...ITEMS,
      want("k", "Kardamom"),
    ]);
    expect(read(first.text).header.misses.map((m) => m.key)).toEqual(["k"]);
    const second = await run("2026-12-09", first.text, ANSWERS, [...ITEMS, want("k", "Kardamom")]);
    expect(second.plan.wanted).toEqual([]);
    expect(second.calls).toEqual([]);
  });
  it("lets the offer of the day end with the day and keeps the regular rows", async () => {
    const first = await run("2026-12-08", "", ANSWERS);
    const soon = await run("2026-12-09", first.text, { [path("Brot")]: searchAnswer([]) }, [want("brot", "Brot")]);
    const c = read(soon.text);
    expect(c.offers).toHaveLength(0);
    expect(c.regular.length).toBeGreaterThan(0);
  });
  it("keeps today's offers when another item is read the same day", async () => {
    const first = await run("2026-12-08", "", ANSWERS);
    const again = await run(
      "2026-12-08",
      first.text,
      { [path("Brot")]: searchAnswer([{ id: "5000001", title: "Beispiel Brot 500g", current: 199 }]) },
      [want("brot", "Brot")],
    );
    const c = read(again.text);
    expect(c.offers).toHaveLength(1);
    expect(c.regular.some((r) => r.product === "Beispiel Brot 500g")).toBe(true);
  });
  it("replaces an offer when the same product is read again at another price on the day", async () => {
    const first = await run("2026-12-08", "", ANSWERS, [ITEMS[0]]);
    const cheaper = searchAnswer(BUTTER.map((p) => (p.id === "1000002" ? { ...p, current: 99 } : p)));
    const again = await run("2026-12-08", first.text, { [path("Butter")]: cheaper }, [ITEMS[0]]);
    expect(again.plan.wanted).toEqual([]);
    const forced = mergeRun(first.text, {
      chain: rewe,
      market: MARKET,
      today: "2026-12-08",
      stamp: "2026-12-08T11:00",
      regular: await rewe.fetchRegular!(
        MARKET,
        [ITEMS[0]],
        fakeGet({ [path("Butter")]: cheaper }, "https://www.rewe.de").get,
        "2026-12-08",
      ),
      wanted: [ITEMS[0]],
    });
    expect(forced.catalog.offers.map((o) => o.price)).toEqual([0.99]);
  });
  it("keeps the earlier note when the run is refused, and records the attempt", async () => {
    const first = await run("2026-12-08", "", ANSWERS);
    const second = await run("2026-12-10", first.text, { [path("Brot")]: "<html>Just a moment</html>" }, [
      want("brot", "Brot"),
    ]);
    // The page is no JSON: the fake get answers it as text, the chain turns it into a refusal.
    expect(second.merged.result).toBe("blocked");
    const c = read(second.text);
    expect(c.regular).toHaveLength(read(first.text).regular.length);
    expect(c.header.attempt).toEqual({ day: "2026-12-10", result: "blocked" });
  });
});

describe("the plan for a chain that costs one request per item", () => {
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) => want(`k${i}`, `Artikel${String.fromCharCode(97 + (i % 26))}${i}`));
  it("takes every due item in one run, also more than 40 (owner decision of 07.12.2026)", () => {
    expect(planStore(rewe, undefined, many(60), "2026-12-08").wanted).toHaveLength(60);
    expect(planStore(rewe, undefined, many(12), "2026-12-08").wanted).toHaveLength(12);
  });
  it("puts the items without any stored price first, then the oldest price, and keeps the list order among equals", () => {
    const catalog = {
      header: { chain: "rewe", sources: [], misses: [] },
      regular: [
        {
          product: "Alt Butter 250g",
          brand: "",
          price: 1,
          amount: "250 g",
          unitPrice: "",
          seen: "2026-10-01",
          kind: "regular" as const,
          id: "r-1",
          page: "",
        },
        {
          product: "Neu Zwiebeln 1 kg",
          brand: "",
          price: 1,
          amount: "1 kg",
          unitPrice: "",
          seen: "2026-11-01",
          kind: "regular" as const,
          id: "r-2",
          page: "",
        },
      ],
    };
    const items = [want("z", "Zwiebeln"), want("b", "Butter"), want("m", "Mehl"), want("e", "Eier")];
    const due = dueItems(items, catalog, "2026-12-20", { neediestFirst: true });
    expect(due.map((d) => d.key)).toEqual(["m", "e", "b", "z"]);
    expect(planStore(rewe, catalog, items, "2026-12-20").wanted.map((d) => d.key)).toEqual(["m", "e", "b", "z"]);
    expect(dueItems(items, catalog, "2026-12-20").map((d) => d.key)).toEqual(["z", "b", "m", "e"]);
  });

  it("the plan's source line names the offers of the day only while the note holds one that is valid", async () => {
    const { text } = await run("2026-12-08", "", ANSWERS);
    const stores = `# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| REWE | REWE Markt | | | ${MARKET.id} | yes |\n`;
    const sourceOn = (today: string) =>
      planInput("# List\n\n- [ ] Butter\n", stores, { catalogs: { rewe: text }, today }).sources?.chains.find(
        (c) => c.id === "rewe",
      );
    expect(sourceOn("2026-12-08")).toMatchObject({ noOffers: true, regular: "byName", dayOffers: true });
    // the next day the offer row is over: the line says regular prices only
    expect(sourceOn("2026-12-09")).toMatchObject({ noOffers: true, regular: "byName", dayOffers: false });
  });
});
