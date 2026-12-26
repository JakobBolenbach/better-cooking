// The 30 % count test compares this week with this week (#704): the rows of next week's page do not raise the baseline, so a run without a
// preview (not published yet, or not reachable) is no changed page.
import { describe, expect, it } from "vitest";
import { fetchAldiOffers, OFFERS_PATH, PREVIEW_PATH } from "../src/chains/aldiNord";
import { fetchAldiSuedOffers } from "../src/chains/aldiSued";
import { ORIGIN } from "../src/chains/aldiSuedData";
import { chainOf } from "../src/chains";
import { fakeGet } from "./chains/fakeGet";
import { normalWeek, offersPage, type FixtureProduct } from "./chains/aldiNordFixtures";
import { REIS, runTable } from "./chains/aldiSuedFixtures";
import { read, run, write } from "./fetchMergeHelpers";

const MANY = 40;

describe("a run without a preview after one with a large preview", () => {
  it("is not changed at Aldi Nord", async () => {
    const products: FixtureProduct[] = Array.from({ length: MANY }, (_, i) => ({
      id: `v${i}`,
      name: `Vorschau ${i}`,
      price: 1.5,
      size: "500-g-Packung",
    }));
    const next = offersPage(products, [
      {
        start: "2026-12-14",
        end: "2026-12-19",
        blocks: [{ title: "Haltbare Produkte", ids: products.map((p) => p.id) }],
      },
    ]);
    const week = normalWeek();
    const first = await fetchAldiOffers(fakeGet({ [OFFERS_PATH]: week, [PREVIEW_PATH]: next }).get, "2026-12-08");
    expect(first.products.filter((p) => p.preview)).toHaveLength(MANY);
    const before = write("", run({ today: "2026-12-08", offers: first }));
    const second = await fetchAldiOffers(fakeGet({ [OFFERS_PATH]: week }).get, "2026-12-09");
    const after = write(before.text, run({ today: "2026-12-09", offers: second }));
    expect(after.m.result).toBe("ok");
    expect(read(after.text).header.baseline).toBe(second.products.length);
  });

  it("is not changed at Aldi Süd", async () => {
    const chain = chainOf("aldi-sued")!;
    const rows = Array.from({ length: MANY }, (_, i) => ({
      ...REIS,
      webshopIdentifier: `v${i}`,
      title: `Vorschau ${i}`,
      customLabel1: "10.12.",
    }));
    const current = Array.from({ length: 8 }, (_, i) => ({
      ...REIS,
      webshopIdentifier: `w${i}`,
      title: `Woche ${i}`,
      customLabel1: "30.11.",
    }));
    const table = runTable(["1"], [current], { ranges: ["1"], perRange: [rows] });
    const first = await fetchAldiSuedOffers(fakeGet(table, ORIGIN).get, "2026-12-02");
    expect(first.products.filter((p) => p.preview)).toHaveLength(MANY);
    const before = write("", run({ chain, today: "2026-12-02", offers: first }));
    expect(before.m.result).toBe("ok");
    const second = await fetchAldiSuedOffers(fakeGet(runTable(["1"], [current]), ORIGIN).get, "2026-12-03");
    const after = write(before.text, run({ chain, today: "2026-12-03", offers: second }));
    expect(after.m.result).toBe("ok");
  });
});
