// The prices of a chain come from the store the route visits (#628, ADR 0012 D1 as amended 14.12.2026): the fetch asks that market when the chain's offers are due
// anyway; until it has been fetched the plan keeps the prices of the market it has, without a gap. Through the planner, chainTargets, barModel and loadRun.
import { describe, expect, it } from "vitest";
import { chainTargets } from "../src/chainUse";
import { barModel } from "../src/fetchBar";
import { headersOf } from "../src/fetchMerge";
import type { FetchHost } from "../src/fetchHost";
import { loadRun } from "../src/fetchRunLoad";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { planInput, runPlan } from "../src/shopPlanItems";
import { defaultVisited, visitedFrom } from "../src/visitedMarkets";

const TODAY = "2026-12-14";
const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const PRICE =
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n";
const FRONT = "---\nplace: 50667 Köln\nplace-coordinates: [50.94, 6.96]\nradius: 30\n---\n";
const note = (rows: string[], front = FRONT) =>
  `${front}# Stores\n\n## Branches\n\n${HEAD}${rows.join("\n")}\n\n## Prices\n\n${PRICE}\n`;
const row = (chain: string, name: string, lat: number, id: string, use = "auto") =>
  `| ${chain} | ${name} | x | ${lat.toFixed(5)}, 6.96000 | ${id} | ${use} |`;
const reg = (product: string, price: number): PriceCatalog["regular"][number] => ({
  product,
  brand: "",
  price,
  amount: product === "Butter" ? "250 g" : "1 l",
  unitPrice: "",
  seen: "2026-12-13",
  kind: "regular",
  id: product,
  page: "",
});
interface Opt {
  fresh?: boolean;
  unlisted?: { id: string; day: string }[];
  regions?: { id: string; region: string }[];
}
/** A chain note: `fresh` means fetched today in the current offer week, else it is from the week before. */
const cat = (chain: string, market: string | undefined, regular: PriceCatalog["regular"], o: Opt = {}): string =>
  formatCatalog(
    {
      header: {
        chain,
        format: "chain",
        fetched: o.fresh ? "2026-12-14T08:00" : "2026-12-08T08:00",
        week: o.fresh ? { from: "2026-12-14", until: "2026-12-20" } : { from: "2026-12-07", until: "2026-12-13" },
        sources: [],
        misses: [],
        ...(market ? { market } : {}),
        ...(o.unlisted ? { unlisted: o.unlisted } : {}),
        ...(o.regions ? { regions: o.regions } : {}),
      },
      offers: [],
      regular,
    },
    chain,
    "en",
  );
const LIST = "# List\n\n- [ ] 1 l Milch\n- [ ] 250 g Butter\n";
// Home is 50.94, 6.96. Kaufland A is 4 km north, Kaufland B 8 km south next to the Penny stop: the cheapest plan {Kaufland, Penny} makes one trip south and visits B,
// though A is the nearest Kaufland (and the market of the note).
const A = 50.94 + 4 / 111.2;
const B = 50.94 - 8 / 111.2;
const ROWS = [
  row("Kaufland", "Kaufland A", A, "DE1001"),
  row("Kaufland", "Kaufland B", B, "DE1002"),
  row("Penny", "Penny B", B - 0.001, "100001"),
];
const catalogs = (o: Opt = {}, market = "DE1001") => ({
  kaufland: cat("kaufland", market, [reg("Milch", 0.5), reg("Butter", 9)], o),
  penny: cat("penny", "100001", [reg("Milch", 9), reg("Butter", 0.5)], o),
});
const visited = (text: string, c: Record<string, string>) => defaultVisited(LIST, text, { catalogs: c, today: TODAY });
const targetOf = (text: string, c: Record<string, string>, v?: Record<string, string>, force = false) =>
  chainTargets(text, headersOf(c), TODAY, force, {}, {}, v).find((t) => t.id === "kaufland");
const ids = (t?: { candidates: { id: string }[] }) => t?.candidates.map((x) => x.id);

describe("which stop the plan visits", () => {
  it("is the stop of a cheaper tour, not the nearest one", () => {
    const c = catalogs();
    const input = planInput(LIST, note(ROWS), { catalogs: c, today: TODAY });
    const plan = runPlan(input, { today: TODAY, mode: "atMost" }).best;
    expect(plan?.stores.map((s) => s.chain).sort()).toEqual(["kaufland", "penny"]);
    expect(visitedFrom(plan)).toEqual({ kaufland: "DE1002", penny: "100001" });
    expect(visited(note(ROWS), c)).toEqual(visitedFrom(plan));
  });
  it("keeps the prices of the note until the visited market has been fetched, with the line, and has no gap", () => {
    const plan = runPlan(planInput(LIST, note(ROWS), { catalogs: catalogs(), today: TODAY }), {
      today: TODAY,
      mode: "atMost",
    }).best;
    const kaufland = plan?.stores.find((s) => s.chain === "kaufland");
    expect(kaufland?.stopId).toBe("DE1002");
    expect(kaufland?.priceMarket).toBe("Kaufland A");
    expect(kaufland?.items[0].price).toBeCloseTo(0.5);
    expect(plan?.missing).toEqual([]);
  });
  it("shows the visited market's prices once it has been fetched: no line, the same stop", () => {
    const c = catalogs({}, "DE1002");
    const plan = runPlan(planInput(LIST, note(ROWS), { catalogs: c, today: TODAY }), {
      today: TODAY,
      mode: "atMost",
    }).best;
    const kaufland = plan?.stores.find((s) => s.chain === "kaufland");
    expect(kaufland?.stopId).toBe("DE1002");
    expect(kaufland?.priceMarket).toBeUndefined();
    expect(visitedFrom(plan).kaufland).toBe("DE1002");
  });
  it("is nothing without a home (no route), or when the stop has no market id of its own", () => {
    const noHome = note(ROWS, "").replace(/\| auto \|/g, "| yes |");
    expect(visited(noHome, catalogs())).toEqual({});
    const osm = [ROWS[0], row("Kaufland", "Kaufland B", B, "osm:node/42"), ROWS[2]];
    expect(visited(note(osm), catalogs()).kaufland).toBeUndefined();
  });
  it("is nothing, not an error, when working the plan out throws", () => {
    const boom = new Proxy(
      {},
      {
        get() {
          throw new Error("unreadable");
        },
      },
    );
    expect(defaultVisited(LIST, note(ROWS), { catalogs: boom, today: TODAY })).toEqual({});
  });
});

describe("the market a fetch asks", () => {
  const text = note(ROWS);
  const V = { kaufland: "DE1002" };
  it("is the visited stop, not the nearest, when the offers are due anyway; then the note's market, then the rest", () => {
    const c = catalogs();
    expect(visited(text, c)).toEqual({ kaufland: "DE1002", penny: "100001" });
    const t = targetOf(text, c, visited(text, c));
    expect(t?.market?.id).toBe("DE1002");
    expect(ids(t)).toEqual(["DE1002", "DE1001"]);
    // no note yet: the offers are due
    expect(targetOf(text, {}, V)?.market?.id).toBe("DE1002");
  });
  it("keeps the note's market while the offers are fresh: a change of the visited stop alone fetches nothing", () => {
    const fresh = catalogs({ fresh: true });
    expect(targetOf(text, fresh, V)?.market?.id).toBe("DE1001");
    expect(ids(targetOf(text, fresh, V))).toEqual(["DE1001", "DE1002"]);
  });
  it("cannot take turns between two stops within a week: A to B and B to A both stay with the note's market", () => {
    expect(targetOf(text, catalogs({ fresh: true }, "DE1002"), { kaufland: "DE1001" })?.market?.id).toBe("DE1002");
    expect(targetOf(text, catalogs({ fresh: true }, "DE1001"), { kaufland: "DE1002" })?.market?.id).toBe("DE1001");
  });
  it("follows the route again when 'fetch again' ignores freshness", () => {
    expect(targetOf(text, catalogs({ fresh: true }), V, true)?.market?.id).toBe("DE1002");
  });
  it("is the old rule without a visited stop, without a market id of its own, or when the stop is no candidate", () => {
    expect(targetOf(text, catalogs())?.market?.id).toBe("DE1001");
    expect(targetOf(text, catalogs(), { kaufland: "osm:node/42" })?.market?.id).toBe("DE1001");
    const osm = [ROWS[0], row("Kaufland", "Kaufland B", B, "osm:node/42")];
    expect(targetOf(note(osm), catalogs(), { kaufland: "osm:node/42" })?.market?.id).toBe("DE1001");
  });
  it("puts the note's market second, after the visited one, then the nearest (the note's market is not the nearest)", () => {
    const three = [...ROWS, row("Kaufland", "Kaufland C", B - 0.1, "DE1003")];
    const c = catalogs({}, "DE1002");
    expect(ids(targetOf(note(three), c, { kaufland: "DE1003" }))).toEqual(["DE1003", "DE1002", "DE1001"]);
  });
  it("falls back to the note's market, not the nearest one, when the visited market is unlisted", () => {
    const three = [...ROWS, row("Kaufland", "Kaufland C", B - 0.1, "DE1003")];
    const c = catalogs({ unlisted: [{ id: "DE1003", day: "2026-12-13" }] }, "DE1002");
    expect(ids(targetOf(note(three), c, { kaufland: "DE1003" }))).toEqual(["DE1002", "DE1001"]);
  });
  it("does not change a chain without markets", () => {
    const aldi = note([row("Aldi Nord", "Aldi Nord", B, "", "yes")]);
    const t = chainTargets(aldi, {}, TODAY, false, {}, {}, { "aldi-nord": "x" })[0];
    expect(t).toMatchObject({ id: "aldi-nord", status: "ready", market: null });
  });
});

describe("without a usable visited stop the note's market goes first, fresh or not", () => {
  const text = note(ROWS);
  it("due and without a visited stop: the note's market (B, not the nearest A)", () => {
    const due = catalogs({}, "DE1002");
    expect(targetOf(text, due)?.market?.id).toBe("DE1002");
    expect(targetOf(text, due, {})?.market?.id).toBe("DE1002");
    expect(targetOf(text, due, { kaufland: "osm:node/42" })?.market?.id).toBe("DE1002");
  });
  it("'fetch again' without a usable visited stop stays with the note's market", () => {
    expect(targetOf(text, catalogs({ fresh: true }, "DE1002"), {}, true)?.market?.id).toBe("DE1002");
  });
  it("the nearest comes first only when the note's market does not qualify", () => {
    expect(targetOf(text, catalogs({}, "DE9999"))?.market?.id).toBe("DE1001");
    expect(targetOf(text, {})?.market?.id).toBe("DE1001");
  });
});

describe("a chain whose stop drops out of the plan within the week", () => {
  const text = note(ROWS);
  const fresh = catalogs({ fresh: true }, "DE1002");
  const cases: [string, Record<string, string> | undefined][] = [
    ["a plan without it (visited {})", {}],
    ["no plan (visited undefined)", undefined],
    ["an osm: stop", { kaufland: "osm:node/42" }],
  ];
  it.each(cases)("stays with the note's market (B, not the nearest A) and nothing is due: %s", (_name, v) => {
    expect(targetOf(text, fresh, v)?.market?.id).toBe("DE1002");
    const model = barModel(text, fresh, TODAY, true, {}, {}, v);
    expect(model.stale).toBeUndefined();
    expect(model.staleNoWeek).toBe(false);
  });
  it("and a run does not download the nearest one in the same week", async () => {
    const host = {
      shoppingText: async () => "# List\n",
      storesText: async () => text,
      catalogs: { readTexts: async () => fresh, readOld: async () => [] },
    } as unknown as FetchHost;
    const run = await loadRun(host, { visited: {} }, TODAY, {
      referenceAllowed: false,
      abandoned: () => false,
      show: () => undefined,
    });
    expect(run?.targets.find((t) => t.id === "kaufland")?.market?.id).toBe("DE1002");
  });
  it("a stale note still names the week of the offers it holds when the run asks the visited stop", () => {
    const c = catalogs({}, "DE1002");
    const model = barModel(text, c, TODAY, true, {}, {}, { kaufland: "DE1001" });
    expect(model.stale?.week).toEqual({ from: "2026-12-07", until: "2026-12-13" });
    expect(model.staleNoWeek).toBe(false);
  });
});

describe("a chain with one flyer per region (Lidl)", () => {
  const lidl = [row("Lidl", "Lidl A", A, "DE10001"), row("Lidl", "Lidl B", B, "DE10002")];
  const old = (regions?: { id: string; region: string }[]) => ({
    lidl: cat("lidl", "DE10001", [reg("Milch", 1)], regions ? { regions } : {}),
  });
  const marketOf = (c: Record<string, string>) =>
    chainTargets(note(lidl), headersOf(c), TODAY, false, {}, {}, { lidl: "DE10002" }).find((t) => t.id === "lidl")
      ?.market?.id;
  it("ignores a visited store whose region is not known: the note's market stays", () => {
    expect(marketOf(old())).toBe("DE10001");
  });
  it("follows it when its region is known and the offers are due", () => {
    expect(marketOf(old([{ id: "DE10002", region: "11" }]))).toBe("DE10002");
  });
});

describe("the fetch bar and the run", () => {
  const text = note(ROWS);
  it("keeps the banner that names the week of the offers it holds, whichever stop the plan visits", () => {
    const c = catalogs();
    const plain = barModel(text, c, TODAY);
    const withRoute = barModel(text, c, TODAY, true, {}, {}, { kaufland: "DE1002", penny: "100001" });
    expect(plain.stale).toEqual({ week: { from: "2026-12-07", until: "2026-12-13" }, since: "2026-12-14" });
    expect(withRoute).toEqual(plain);
  });
  it("shows nothing due right after a run: fresh offers, whichever stop the plan visits", () => {
    const model = barModel(text, catalogs({ fresh: true }), TODAY, true, {}, {}, { kaufland: "DE1002" });
    expect(model.stale).toBeUndefined();
    expect(model.staleNoWeek).toBe(false);
  });
  const host = (shopping: string, c: Record<string, string>, stores = text): FetchHost =>
    ({
      shoppingText: async () => shopping,
      storesText: async () => stores,
      catalogs: { readTexts: async () => c, readOld: async () => [] },
    }) as unknown as FetchHost;
  const deps = { referenceAllowed: false, abandoned: () => false, show: () => undefined };
  const marketOfRun = async (request: Parameters<typeof loadRun>[1], c = catalogs()) =>
    (await loadRun(host(LIST, c), request, TODAY, deps))?.targets.find((t) => t.id === "kaufland")?.market?.id;
  it("a run asks the market of the default plan's route, not the nearest", async () => {
    expect(await marketOfRun({})).toBe("DE1002");
  });
  it("a run asks the market of the plan the page shows when it gives its stops, and the nearest when it gives none", async () => {
    expect(await marketOfRun({ visited: { kaufland: "DE1001" } })).toBe("DE1001");
    expect(await marketOfRun({ visited: {} })).toBe("DE1001");
  });
});
