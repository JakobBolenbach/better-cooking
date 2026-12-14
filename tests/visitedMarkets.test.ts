// The prices of a chain come from the store the route visits (#628, ADR 0012 D1 as amended 14.12.2026): the fetch asks that market; until it has been fetched the
// plan keeps the prices of the market it has, without a gap. Through visitedMarkets, chainTargets and the planner.
import { describe, expect, it } from "vitest";
import { chainTargets } from "../src/chainUse";
import { headersOf } from "../src/fetchMerge";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { planInput, runPlan } from "../src/shopPlanItems";
import { visitedMarkets } from "../src/visitedMarkets";

const TODAY = "2026-12-14";
const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const PRICE =
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n";
const FRONT = "---\nplace: 50667 Köln\nplace-coordinates: [50.94, 6.96]\nradius: 30\n---\n";
const note = (rows: string[], front = FRONT) =>
  `${front}# Stores\n\n## Branches\n\n${HEAD}${rows.join("\n")}\n\n## Prices\n\n${PRICE}\n`;
const row = (chain: string, name: string, lat: number, id: string) =>
  `| ${chain} | ${name} | x | ${lat.toFixed(5)}, 6.96000 | ${id} | auto |`;
const reg = (product: string, price: number): PriceCatalog["regular"][number] => ({
  product,
  brand: "",
  price,
  amount: "1 l",
  unitPrice: "",
  seen: "2026-12-13",
  kind: "regular",
  id: product,
  page: "",
});
const cat = (market: string, price = 1, unlisted: { id: string; day: string }[] = []): string =>
  formatCatalog(
    {
      header: {
        chain: "kaufland",
        format: "chain",
        fetched: "2026-12-13T10:00",
        week: { from: "2026-12-14", until: "2026-12-20" },
        sources: [],
        misses: [],
        market,
        ...(unlisted.length ? { unlisted } : {}),
      },
      offers: [],
      regular: [reg("Milch", price)],
    },
    "Kaufland",
    "en",
  );
const LIST = "# List\n\n- [ ] 1 l Milch\n";
// Kaufland A is 4 km north of home, B 2 km south: the route goes to B (the nearer one), the prices of the note are A's.
const A = 50.94 + 4 / 111.2;
const B = 50.94 - 2 / 111.2;
const ROWS = [row("Kaufland", "Kaufland A", A, "DE1001"), row("Kaufland", "Kaufland B", B, "DE1002")];
const visited = (text: string, catalogs: Record<string, string>) =>
  visitedMarkets(LIST, text, { catalogs, today: TODAY });
const market = (text: string, catalogs: Record<string, string>, v: Record<string, string>) =>
  chainTargets(text, headersOf(catalogs), TODAY, false, {}, {}, v).find((t) => t.id === "kaufland");

describe("the market a fetch asks", () => {
  it("is the stop the route visits, while the prices in the note are from another market", () => {
    const catalogs = { kaufland: cat("DE1001") };
    const v = visited(note(ROWS), catalogs);
    expect(v).toEqual({ kaufland: "DE1002" });
    const t = market(note(ROWS), catalogs, v);
    expect(t?.market?.id).toBe("DE1002");
    // the next in line is the old rule's market, so a visited market that is gone falls back to it
    expect(t?.candidates.map((c) => c.id)).toEqual(["DE1002", "DE1001"]);
  });
  it("keeps the prices of the note until the visited market has been fetched, with the line that names it, and has no gap", () => {
    const catalogs = { kaufland: cat("DE1001", 0.9) };
    const input = planInput(LIST, note(ROWS), { catalogs, today: TODAY });
    const plan = runPlan(input, { today: TODAY, mode: "atMost" }).best;
    const kaufland = plan?.stores[0];
    expect(kaufland?.stopId).toBe("DE1002");
    expect(kaufland?.priceMarket).toBe("Kaufland A");
    expect(kaufland?.items).toHaveLength(1);
    expect(kaufland?.items[0].price).toBeCloseTo(0.9);
    expect(plan?.missing).toEqual([]);
  });
  it("is the visited market's prices once it has been fetched: no line any more, and the same stop is visited", () => {
    const catalogs = { kaufland: cat("DE1002", 0.95) };
    const input = planInput(LIST, note(ROWS), { catalogs, today: TODAY });
    const kaufland = runPlan(input, { today: TODAY, mode: "atMost" }).best?.stores[0];
    expect(kaufland?.stopId).toBe("DE1002");
    expect(kaufland?.priceMarket).toBeUndefined();
    expect(kaufland?.items[0].price).toBeCloseTo(0.95);
    expect(visited(note(ROWS), catalogs)).toEqual({ kaufland: "DE1002" });
  });
  it("is the old rule (the nearest to home) without a home, because there is no route", () => {
    const noHome = note(ROWS, "");
    // `yes` rows: without a place only they are used
    const text = noHome.replace(/\| auto \|/g, "| yes |");
    expect(visited(text, { kaufland: cat("DE1001") })).toEqual({});
    expect(market(text, { kaufland: cat("DE1001") }, {})?.market?.id).toBe("DE1001");
  });
  it("is the old rule when the visited stop has no market id of its own (hand: or osm:)", () => {
    const rows = [row("Kaufland", "Kaufland A", A, "DE1001"), row("Kaufland", "Kaufland B", B, "osm:node/42")];
    const catalogs = { kaufland: cat("DE1001") };
    expect(visited(note(rows), catalogs)).toEqual({});
    expect(market(note(rows), catalogs, {})?.market?.id).toBe("DE1001");
    // a visited id that is no candidate (a stranger's) changes nothing either
    expect(market(note(rows), catalogs, { kaufland: "osm:node/42" })?.market?.id).toBe("DE1001");
  });
  it("is the old rule when the visited market is unlisted, so the fetch falls back to the nearest one with prices", () => {
    const text = cat("DE1001", 1, [{ id: "DE1002", day: "2026-12-13" }]);
    const v = { kaufland: "DE1002" };
    const t = market(note(ROWS), { kaufland: text }, v);
    expect(t?.candidates.map((c) => c.id)).toEqual(["DE1001"]);
    expect(t?.market?.id).toBe("DE1001");
  });
  it("does not change a chain without markets or one the plan does not visit", () => {
    const aldi = [row("Aldi Nord", "Aldi Nord", B, "")];
    const t = chainTargets(note(aldi), {}, TODAY, false, {}, {}, { "aldi-nord": "x" })[0];
    expect(t).toMatchObject({ id: "aldi-nord", status: "ready", market: null });
    expect(market(note(ROWS), {}, {})?.market?.id).toBe("DE1002");
  });
});
