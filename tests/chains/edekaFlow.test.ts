// An EDEKA offer page through the whole way: the chain's rows, the note the run writes (one prices note for the chain, the market in its header), and the
// second run that must not make a changed page overwrite it.
import { describe, expect, it } from "vitest";
import { edeka } from "../../src/chains/edeka";
import type { Market } from "../../src/chains/types";
import { mergeRun } from "../../src/fetchMerge";
import { planStore } from "../../src/fetchPlan";
import { parseCatalog } from "../../src/priceCatalog";
import { formatCatalog } from "../../src/priceCatalogWrite";
import { OFFERS, offersPage, type FxOffer } from "./edekaFixtures";
import { fakeGet } from "./fakeGet";

const TODAY = "2026-12-02";
const MARKET: Market = { chain: "edeka", id: "700101", label: "EDEKA Beispiel, Musterweg 1, 50667 Beispielstadt" };
const PATH = "/maerkte/700101/angebote/";

/** Enough food offers for the count test (at least five without an earlier count). */
const WEEK: FxOffer[] = [
  ...OFFERS,
  { title: "Beispiel Apfel", fixed: { price: "1.99" }, pack: "1 kg" },
  { title: "Probe Butter", fixed: { price: "1.79" }, pack: "250 g" },
];

async function run(html: string, before = "") {
  const { get, calls } = fakeGet({ [PATH]: html }, "https://www.edeka.de");
  const plan = planStore(edeka, undefined, [], TODAY);
  const offers = await edeka.fetchOffers(MARKET, get, TODAY);
  const merged = mergeRun(before, {
    chain: edeka,
    market: MARKET,
    today: TODAY,
    stamp: `${TODAY}T10:00`,
    offers,
    wanted: plan.wanted,
  });
  return { merged, calls, text: formatCatalog(merged.catalog, "EDEKA", "en") };
}

describe("an EDEKA run", () => {
  it("writes the food offers with price, app price, pack, base price and days, and the market into the header", async () => {
    const { merged, text, calls } = await run(offersPage({ offers: WEEK }));
    expect(calls).toHaveLength(1);
    expect(merged.result).toBe("ok");
    const read = parseCatalog(text);
    if (!read.ok) throw new Error(read.problem);
    expect(read.catalog.header).toMatchObject({ chain: "edeka", market: MARKET.id, parser: "edeka@1" });
    expect(read.catalog.offers).toHaveLength(6);
    const milk = read.catalog.offers.find((o) => o.product === "Probe Milchdrink")!;
    expect(milk).toMatchObject({
      price: 0.69,
      appPrice: 0.59,
      amount: "400 ml",
      from: "2026-11-30",
      until: "2026-12-05",
    });
    const app = read.catalog.offers.find((o) => o.product === "Nur App Joghurt")!;
    expect(app.price).toBeUndefined();
    expect(app.appPrice).toBe(0.49);
    expect(read.catalog.regular).toHaveLength(0);
  });
  it("keeps the earlier note when the next page is not understood", async () => {
    const first = await run(offersPage({ offers: WEEK }));
    const second = await run("<html>neu</html>", first.text);
    expect(second.merged.result).toBe("changed");
    const read = parseCatalog(second.text);
    if (!read.ok) throw new Error(read.problem);
    expect(read.catalog.offers).toHaveLength(6);
    expect(read.catalog.header.attempt?.result).toBe("changed");
  });
  it("replaces the offers of the week with the new ones and ends changed when far fewer arrive (30 % rule)", async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...OFFERS[0], title: `Artikel ${i}`, id: undefined }));
    const first = await run(offersPage({ offers: many }));
    const second = await run(offersPage({ offers: [OFFERS[0], OFFERS[1]] }), first.text);
    expect(second.merged.result).toBe("changed");
  });
});
