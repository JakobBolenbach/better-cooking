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
import { MARKETS, marketPage } from "./fristoFixtures";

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

describe("a Fristo run", () => {
  it("writes the highlights as offers and the permanent prices as regular rows, the deposit in its own column", async () => {
    const { merged, text } = await run(marketPage());
    expect(merged.result).toBe("ok");
    const read = parseCatalog(text);
    if (!read.ok) throw new Error(read.problem);
    expect(read.catalog.header).toMatchObject({ chain: "fristo", market: MARKET.id, parser: "fristo@1" });
    expect(read.catalog.offers).toHaveLength(2);
    expect(read.catalog.regular).toHaveLength(4);
    const water = read.catalog.regular.find((r) => r.product === "Mineralwasser Naturell")!;
    expect(water).toMatchObject({ price: 5.49, deposit: 2.4, amount: "6 l", brand: "Musterquelle" });
    expect(water.kind).toBe("regular");
  });
  it("writes a note for a quiet week without highlights and does not end changed", async () => {
    const { r, merged } = await run(marketPage({ highlights: [] }));
    expect(merged.result).toBe("ok");
    expect(merged.entry.outcome.status).toBe("ok");
    expect(worthWriting({ offers: { status: "ok", products: [], urls: [] }, chain: r.chain })).toBe(true);
    expect(worthWriting({ offers: { status: "ok", products: [], urls: [] } })).toBe(false);
  });
  it("a quiet week after weeks with highlights is not a changed page either", async () => {
    const first = await run(marketPage());
    const second = await run(marketPage({ highlights: [] }), first.text);
    expect(second.merged.entry.outcome.status).toBe("ok");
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
