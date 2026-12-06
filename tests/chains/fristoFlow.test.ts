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
const MARKET: Market = { chain: "fristo", id: `9001/${MARKETS[0].slug}`, label: "Fristo Beispielhausen" };
const PATH = `/angebote-maerkte/marktfinder/marktdetail/${MARKETS[0].slug}/`;
const WANTED = [{ key: "orangenlimonade", name: "Orangenlimonade", unit: "ml" }];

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
    const water = read.catalog.regular.find((r) => r.product === "Naturell")!;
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
    const fewer = PERMANENT.filter((b) => b.name !== "Cola Mix").map((b) =>
      b.name === "Apfelsaft" ? { ...b, name: "Apfelsaft naturtrüb" } : b,
    );
    const second = await run(marketPage({ permanent: fewer }), first.text);
    const names = second.merged.catalog.regular.map((r) => r.product).sort();
    expect(names).toEqual(["Apfelsaft naturtrüb", "Medium", "Naturell", "Hell", "Orangenlimonade"].sort());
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
  const STORES =
    "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Fristo | Fristo Beispielhausen | y | | | yes |\n";
  /** The plan lines of a one-item list over the note a run wrote. */
  async function planLines(item: string) {
    const { text } = await run(marketPage());
    const i = planInput(`- [ ] ${item}\n`, STORES, { catalogs: { fristo: text }, today: TODAY });
    const req = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 0 } };
    return planView(runPlan(i, req), i, req)?.stores.flatMap((s) => s.lines) ?? [];
  }
  it("the plan prices a list item named like a variety and shows the deposit apart", async () => {
    const lines = await planLines("3 l Orangenlimonade");
    expect(lines.find((l) => l.product?.includes("Orangenlimonade"))).toMatchObject({ price: 10.99, deposit: 3.3 });
  });
  it("a list item Mineralwasser gets the price of a brand of the table (SilberQuelle Naturell) with its deposit, shown under the page's own name", async () => {
    const page = marketPage({
      permanent: [
        { brand: "SilberQuelle", name: "Naturell", line: "6x 1,0 l | 0,92 €/l | 2,40 € Pfand", price: "5,49 &euro;" },
        ...PERMANENT.slice(1),
      ],
    });
    const { text } = await run(page);
    expect(text).not.toMatch(/Mineralwasser/);
    const i = planInput("- [ ] 3 l Mineralwasser\n", STORES, { catalogs: { fristo: text }, today: TODAY });
    const req = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 0 } };
    const lines = planView(runPlan(i, req), i, req)?.stores.flatMap((s) => s.lines) ?? [];
    expect(lines.filter((l) => l.price !== undefined)).toHaveLength(1);
    const priced = lines.find((l) => l.price !== undefined);
    expect(priced?.product).toContain("Naturell");
    expect(priced?.deposit).toBe(2.4);
  });
  it("a generic list item (Mineralwasser) gets no Fristo price when the brand is not in the table: the real page has no kind word, only brand and variety", async () => {
    const lines = await planLines("3 l Mineralwasser");
    expect(lines.filter((l) => l.price !== undefined)).toEqual([]);
  });
  // Cola is a different product from the mixed drink "Cola Mix" (the real page has one, brand Vitaperle). The matcher rule is part of the
  // names work (A3, #305 round); until it is merged this stays a todo and is not evidence that Cola is covered.
  it.todo("a list item Cola does not get the price of Cola Mix");
});

describe("a Fristo list that is much longer than the thin page, across weeks", () => {
  const TWENTY = Array.from({ length: 20 }, (_, i) => ({
    brand: `Marke${i}`,
    name: `Sorte${i}`,
    line: "6x 1,0 l | 1,00 €/l | 2,40 € Pfand",
    price: "5,99 &euro;",
  }));
  const day = (n: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  async function at(n: number, html: string, before: string, parts: "both" | "regular" | "offers") {
    const chain = createFristo();
    const { get } = fakeGet({ [PATH]: html }, "https://www.fristo.de");
    const today = day(n);
    const offers = parts === "regular" ? undefined : await chain.fetchOffers(MARKET, get, today);
    const regular = parts === "offers" ? undefined : await chain.fetchRegular!(MARKET, WANTED, get, today);
    const merged = mergeRun(before, {
      chain,
      market: MARKET,
      today,
      stamp: `${today}T10:00`,
      ...(offers ? { offers } : {}),
      ...(regular ? { regular } : {}),
      wanted: WANTED,
    });
    return { merged, text: formatCatalog(merged.catalog, "Fristo", "en") };
  }
  it("the regular part alone 31 days later with a thin page changes nothing (the offers reads renewed the rows' seen day)", async () => {
    const full = marketPage({ permanent: TWENTY, highlights: [] });
    const first = await at(0, full, "", "both");
    const weekly = await at(21, full, first.text, "offers");
    expect(weekly.merged.catalog.regular.every((r) => r.seen === day(21))).toBe(true);
    const thin = await at(31, marketPage({ permanent: TWENTY.slice(0, 5), highlights: [] }), weekly.text, "regular");
    expect(thin.merged.result).toBe("changed");
    expect(thin.merged.catalog.regular).toHaveLength(20);
  });
  it("a note whose rows are older than 28 days uses the header's count of the last offers read as the baseline", async () => {
    const full = marketPage({ permanent: TWENTY, highlights: [] });
    const first = await at(0, full, "", "both");
    // Rows of the day 0, the header read on day 20 (as an older note of this version would be).
    const aged = first.text.replace(/(fetched: \d{4}-\d{2}-\d{2})/, `fetched: ${day(20)}`);
    expect(aged).not.toBe(first.text);
    const thin = await at(31, marketPage({ permanent: TWENTY.slice(0, 5), highlights: [] }), aged, "regular");
    expect(thin.merged.result).toBe("changed");
    expect(thin.merged.catalog.regular).toHaveLength(20);
    const same = await at(31, full, aged, "regular");
    expect(same.merged.result).toBe("ok");
  });
  it("a changed price is not marked as seen again by the offers read", async () => {
    const first = await at(0, marketPage({ permanent: TWENTY, highlights: [] }), "", "both");
    const dearer = TWENTY.map((b, i) => (i === 0 ? { ...b, price: "6,99 &euro;" } : b));
    const next = await at(7, marketPage({ permanent: dearer, highlights: [] }), first.text, "offers");
    const rows = next.merged.catalog.regular;
    expect(rows.find((r) => r.product === "Sorte0")?.seen).toBe(day(0));
    expect(rows.find((r) => r.product === "Sorte1")?.seen).toBe(day(7));
  });
});
