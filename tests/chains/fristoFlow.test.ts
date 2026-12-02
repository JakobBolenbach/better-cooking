// A Fristo market page through the whole way: the chain's rows, the note the run writes, and the plan that reads it.
import { describe, expect, it } from "vitest";
import { createFristo } from "../../src/chains/fristo";
import type { Market } from "../../src/chains/types";
import { mergeRun, worthWriting } from "../../src/fetchMerge";
import { planStore } from "../../src/fetchPlan";
import { parseCatalog } from "../../src/priceCatalog";
import { formatCatalog } from "../../src/priceCatalogWrite";
import { planInput, runPlan } from "../../src/shopPlanItems";
import { planView } from "../../src/shopPlanView";
import { fakeGet } from "./fakeGet";
import { HIGHLIGHTS, MARKETS, marketPage, PERMANENT } from "./fristoFixtures";

const TODAY = "2026-12-02";
const MARKET: Market = { chain: "fristo", id: `232/${MARKETS[0].slug}`, label: "Fristo Beispielhausen" };
const PATH = `/angebote-maerkte/marktfinder/marktdetail/${MARKETS[0].slug}/`;
const WANTED = [{ key: "mineralwasser", name: "Mineralwasser", unit: "ml" }];

async function run(html: string, before = "") {
  const chain = createFristo();
  const { get } = fakeGet({ [PATH]: html }, "https://www.fristo.de");
  const plan = planStore(chain, undefined, WANTED, TODAY);
  const offers = await chain.fetchOffers(MARKET, get, TODAY);
  const regular = await chain.fetchRegular!(MARKET, plan.wanted, get, TODAY);
  const r = { chain, market: MARKET, today: TODAY, stamp: `${TODAY}T10:00`, offers, regular, wanted: plan.wanted };
  const merged = mergeRun(before, r);
  return { r, merged, text: formatCatalog(merged.catalog, "Fristo", "en") };
}

/** Only the regular part runs (the offers of the week are fresh), as `planStore` decides. */
async function runRegular(html: string, before: string) {
  const chain = createFristo();
  const { get } = fakeGet({ [PATH]: html }, "https://www.fristo.de");
  const regular = await chain.fetchRegular!(MARKET, WANTED, get, TODAY);
  const merged = mergeRun(before, {
    chain,
    market: MARKET,
    today: TODAY,
    stamp: `${TODAY}T10:00`,
    regular,
    wanted: WANTED,
  });
  return { merged, text: formatCatalog(merged.catalog, "Fristo", "en") };
}

describe("a Fristo run", () => {
  it("writes the highlights as offers and the permanent prices as regular rows, the deposit in its own column", async () => {
    const { merged, text } = await run(marketPage());
    expect(merged.result).toBe("ok");
    const read = parseCatalog(text);
    if (!read.ok) throw new Error(read.problem);
    expect(read.catalog.header).toMatchObject({ chain: "fristo", market: MARKET.id, parser: "fristo@1" });
    expect(read.catalog.offers).toHaveLength(2);
    expect(read.catalog.regular).toHaveLength(6);
    const water = read.catalog.regular.find((r) => r.product === "Mineralwasser Naturell")!;
    expect(water).toMatchObject({ price: 5.49, deposit: 2.4, amount: "6 l", brand: "Musterquelle" });
    expect(water.kind).toBe("regular");
  });
  it("writes a note for a quiet week without highlights and does not end changed", async () => {
    const { merged } = await run(marketPage({ highlights: [] }));
    expect(merged.result).toBe("ok");
    expect(merged.entry.outcome.status).toBe("ok");
    expect(merged.catalog.header.baseline).toBe(6);
    // The page's rows count (6 permanent prices), not only the offers: a read with no offers is still a fact to write.
    expect(worthWriting({ offers: { status: "ok", products: [], urls: [], counted: 6 } })).toBe(true);
    expect(worthWriting({ offers: { status: "ok", products: [], urls: [] } })).toBe(false);
  });
  it("a quiet week after weeks with highlights is not a changed page either", async () => {
    const first = await run(marketPage());
    const second = await run(marketPage({ highlights: [] }), first.text);
    expect(second.merged.entry.outcome.status).toBe("ok");
  });
  it("a drink that left the permanent list leaves the note; a changed name leaves no twin behind", async () => {
    const first = await run(marketPage());
    const fewer = PERMANENT.filter((b) => b.name !== "Cola").map((b) =>
      b.name === "Apfelsaft" ? { ...b, name: "Apfelsaft naturtrüb" } : b,
    );
    const second = await run(marketPage({ permanent: fewer }), first.text);
    const names = second.merged.catalog.regular.map((r) => r.product).sort();
    expect(names).toEqual(
      ["Apfelsaft naturtrüb", "Mineralwasser Medium", "Mineralwasser Naturell", "Hell", "Orangenlimonade"].sort(),
    );
  });
  it("a page that lost most of its rows ends changed by the count of the whole page, not by the highlights", async () => {
    const first = await run(marketPage());
    expect(first.merged.catalog.header.baseline).toBe(8);
    const thin = await run(marketPage({ permanent: PERMANENT.slice(0, 2), highlights: [] }), first.text);
    expect(thin.merged.result).toBe("changed");
    expect(thin.merged.catalog.regular).toHaveLength(6);
  });
  it("a thin page in a run of the regular part alone (fresh offers) changes nothing and ends changed", async () => {
    const first = await run(marketPage());
    const thin = await runRegular(marketPage({ permanent: PERMANENT.slice(0, 1), highlights: [] }), first.text);
    expect(thin.merged.result).toBe("changed");
    expect(thin.merged.catalog.regular).toHaveLength(6);
    expect(thin.merged.catalog.header.misses).toEqual([]);
    const same = await runRegular(marketPage({ highlights: [] }), first.text);
    expect(same.merged.result).toBe("ok");
    expect(same.merged.catalog.regular).toHaveLength(6);
  });
  it("highlights with a changed date format leave only the highlights out; the permanent prices are written", async () => {
    const hl = HIGHLIGHTS.map((h) => ({ ...h, box: { ...h.box, line: "0,75 l | 10,65€/l bis 24.12.2026" } }));
    const { merged } = await run(marketPage({ highlights: hl }));
    expect(merged.result).toBe("ok");
    expect(merged.entry.outcome.status).toBe("partial");
    expect(merged.entry.outcome.note).toMatch(/highlights/);
    expect(merged.catalog.offers).toHaveLength(0);
    expect(merged.catalog.regular).toHaveLength(6);
  });
  it("the plan prices a list item Mineralwasser from the permanent prices and shows the deposit apart", async () => {
    const { text } = await run(marketPage());
    const stores =
      "# Stores\n\n## Fristo Beispielhausen\n- Chain: fristo\n- Market: 232/x · y\n- Prices: [[Prices/Fristo]]\n";
    const i = planInput("- [ ] 3 l Mineralwasser\n", stores, {
      catalogs: { "fristo beispielhausen": text },
      today: TODAY,
    });
    const req = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 0 } };
    const view = planView(runPlan(i, req), i, req);
    const line = view?.stores.flatMap((s) => s.lines).find((l) => l.product?.includes("Mineralwasser"));
    expect(line).toMatchObject({ product: "Mineralwasser Medium", price: 3.99, deposit: 3.3 });
  });
});
