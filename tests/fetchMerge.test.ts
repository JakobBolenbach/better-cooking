import { describe, expect, it } from "vitest";
import { chainOf } from "../src/chains";
import type { FetchedProduct } from "../src/chains/types";
import { combine, currentCatalog, worthWriting, type ChainRun } from "../src/fetchMerge";
import { offersFresh, planStore } from "../src/fetchPlan";
import { parseCatalog } from "../src/priceCatalog";
import { aldi, TODAY, WEEK, offer, regular, outcome, many, run, read, write } from "./fetchMergeHelpers";

describe("offers", () => {
  it("writes the offers with the week, fetch time, parser, baseline and result", () => {
    const { m, text } = write(
      "",
      run({ offers: outcome({ products: many(6), week: WEEK, urls: ["https://www.aldi-nord.de/angebote.html"] }) }),
    );
    const c = read(text);
    expect(c.offers).toHaveLength(6);
    expect(c.header).toMatchObject({
      chain: "aldi-nord",
      fetched: `${TODAY}T14:05`,
      week: WEEK,
      attempt: { day: TODAY, result: "ok" },
      baseline: 6,
      parser: "aldi-nord@1",
    });
    expect(c.header.sources).toEqual(["https://www.aldi-nord.de/angebote.html"]);
    expect(c.offers[0]).toMatchObject({ amount: "500 g", price: 1 });
    expect(m.entry.offers).toBe(6);
  });
  it("a new fetch replaces the offers as a whole", () => {
    const first = write("", run({ offers: outcome({ products: many(6), week: WEEK }) })).text;
    const second = write(
      first,
      run({ offers: outcome({ products: [...many(5)].map((p) => ({ ...p, id: `n${p.id}` })), week: WEEK }) }),
    ).text;
    const ids = read(second).offers.map((o) => o.id);
    expect(ids.every((i) => i.startsWith("n"))).toBe(true);
  });
  it("a row with no plausible price is dropped, never written as 0", () => {
    const products = [
      ...many(6),
      offer("zero", 0),
      offer("none", undefined),
      offer("app", undefined, { appPrice: 0.79 }),
    ];
    const c = read(write("", run({ offers: outcome({ products, week: WEEK }) })).text);
    expect(c.offers.map((o) => o.id)).toContain("app");
    expect(c.offers.map((o) => o.id)).not.toContain("zero");
    expect(c.offers.map((o) => o.id)).not.toContain("none");
    expect(c.offers.find((o) => o.id === "app")?.price).toBeUndefined();
  });
  it("preview rows give the preview week and never move the current week", () => {
    const next = offer("nx", 1.1, { from: "2026-12-07", until: "2026-12-12", preview: true });
    const c = read(write("", run({ offers: outcome({ products: [...many(5), next], week: WEEK }) })).text);
    expect(c.header.week).toEqual(WEEK);
    expect(c.header.preview).toEqual({ from: "2026-12-07", until: "2026-12-12" });
    expect(c.offers).toHaveLength(6);
  });
  it("the struck-through price becomes an earlier row, that stays when the offers are replaced", () => {
    const p = offer("s", 0.79, { earlier: 0.99 });
    const first = write("", run({ offers: outcome({ products: [...many(5), p], week: WEEK }) })).text;
    expect(read(first).regular).toEqual([
      expect.objectContaining({ kind: "earlier", price: 0.99, seen: TODAY, page: "" }),
    ]);
    const second = write(
      first,
      run({ offers: outcome({ products: many(5).map((x) => ({ ...x, id: `z${x.id}` })), week: WEEK }) }),
    ).text;
    expect(read(second).regular).toHaveLength(1);
  });
  it("an earlier price not above the price is no earlier row", () => {
    const c = read(
      write("", run({ offers: outcome({ products: [...many(5), offer("s", 0.99, { earlier: 0.99 })], week: WEEK }) }))
        .text,
    );
    expect(c.regular).toEqual([]);
  });
});

describe("what is not written", () => {
  const good = write("", run({ offers: outcome({ products: many(10), week: WEEK }) })).text;
  it.each(["blocked", "changed", "offline", "error"] as const)(
    "%s keeps the rows and records the attempt",
    (status) => {
      const after = write(good, run({ today: "2026-12-03", offers: outcome({ status }) }));
      const c = read(after.text);
      expect(c.offers).toHaveLength(10);
      expect(c.header.fetched).toBe(`${TODAY}T14:05`);
      expect(c.header.attempt).toEqual({ day: "2026-12-03", result: status });
      expect(after.m.entry.outcome.status).toBe(status);
      expect(after.m.entry.keptDay).toBe(TODAY);
    },
  );
  it("every market of the chain unlisted keeps the rows, lists the markets and records the attempt as `unlisted`", () => {
    const after = write(good, {
      ...run({ today: "2026-12-03" }),
      offers: undefined,
      unlisted: ["1930734"],
      unlistedAll: true,
    });
    const c = read(after.text);
    expect(c.offers).toHaveLength(10);
    expect(c.header.fetched).toBe(`${TODAY}T14:05`);
    expect(c.header.attempt).toEqual({ day: "2026-12-03", result: "unlisted" });
    expect(c.header.unlisted).toEqual([{ id: "1930734", day: "2026-12-03" }]);
    expect(worthWriting({ unlisted: ["1"] })).toBe(true);
    expect(worthWriting({ unlistedAll: true })).toBe(true);
  });
  it("a refusal on a first fetch writes a note with no rows and the attempt", () => {
    const c = read(write("", run({ offers: outcome({ status: "blocked" }) })).text);
    expect(c.offers).toEqual([]);
    expect(c.header.attempt?.result).toBe("blocked");
    expect(c.header.fetched).toBeUndefined();
  });
  it("fewer than 30 % of the last count is changed and writes nothing new", () => {
    const after = write(good, run({ today: "2026-12-03", offers: outcome({ products: many(2), week: WEEK }) }));
    expect(after.m.entry.outcome.status).toBe("changed");
    expect(read(after.text).offers).toHaveLength(10);
  });
  it("30 % or more is accepted and moves the baseline", () => {
    const after = write(good, run({ today: "2026-12-03", offers: outcome({ products: many(3), week: WEEK }) }));
    expect(after.m.entry.outcome.status).toBe("ok");
    expect(read(after.text).header.baseline).toBe(3);
  });
  it("without a baseline fewer than 5 rows are changed", () => {
    expect(write("", run({ offers: outcome({ products: many(4), week: WEEK }) })).m.entry.outcome.status).toBe(
      "changed",
    );
  });
  it("the baseline is forgotten after 28 days and by another parser version", () => {
    const old = good.replace(`fetched: ${TODAY}T14:05`, "fetched: 2026-10-01T10:00");
    expect(write(old, run({ offers: outcome({ products: many(5), week: WEEK }) })).m.entry.outcome.status).toBe("ok");
    const other = good.replace("parser: aldi-nord@1", "parser: aldi-nord@0");
    expect(write(other, run({ offers: outcome({ products: many(5), week: WEEK }) })).m.entry.outcome.status).toBe("ok");
  });
  it("a partial run without rows is not worth writing; a failed one is", () => {
    expect(worthWriting({ offers: outcome({ status: "partial" }) })).toBe(false);
    expect(worthWriting({ offers: outcome({ status: "blocked" }) })).toBe(true);
    expect(worthWriting({ offers: outcome({ status: "partial", products: many(2) }) })).toBe(true);
  });
  it("a regular part with only gone pages is worth writing (the dead rows must drop), a cut one is not", () => {
    expect(worthWriting({ regular: outcome({ gone: ["/p/z1"] }) })).toBe(true);
    expect(worthWriting({ regular: outcome({ status: "partial", gone: ["/p/z1"] }) })).toBe(true);
    expect(worthWriting({ regular: outcome({ gone: [] }) })).toBe(false);
  });
});

describe("regular prices", () => {
  const base = write("", run({ offers: outcome({ products: many(6), week: WEEK }) })).text;
  const wanted = [
    { key: "zwiebeln", name: "Zwiebeln" },
    { key: "milch", name: "Milch" },
  ];
  it("merges by Id, the newest Seen wins, and earlier rows stay", () => {
    const r1 = write(
      base,
      run({
        regular: outcome({ products: [regular("1", 1.5, "/p/z1"), regular("2", 2, "/p/z2")], misses: ["milch"] }),
        wanted,
        today: "2026-11-20",
        stamp: "x",
      }),
    );
    const r2 = write(
      r1.text,
      run({ regular: outcome({ products: [regular("1", 1.7, "/p/z1")] }), wanted: [wanted[0]] }),
    );
    const rows = read(r2.text).regular;
    expect(rows.find((r) => r.id === "r-1")).toMatchObject({ price: 1.7, seen: TODAY, page: "/p/z1" });
    expect(rows.find((r) => r.id === "r-2")).toMatchObject({ price: 2, seen: "2026-11-20" });
    expect(r2.m.entry.regular).toBe(1);
  });
  it("drops the regular rows of the pages the chain reports gone, and keeps the others", () => {
    const first = write(
      base,
      run({
        regular: outcome({ products: [regular("1", 1.5, "/p/z1"), regular("2", 2, "/p/z2")] }),
        wanted,
        today: "2026-11-20",
      }),
    );
    const second = write(first.text, run({ regular: outcome({ gone: ["/p/z1"] }), wanted: [wanted[0]] }));
    expect(read(second.text).regular.map((r) => r.id)).toEqual(["r-2"]);
    // A failed run writes no changes, so nothing is dropped.
    const failed = write(first.text, run({ regular: outcome({ status: "blocked", gone: ["/p/z1"] }), wanted }));
    expect(read(failed.text).regular).toHaveLength(2);
  });
  it("does not touch the offers or the fetch time of a regular-only run", () => {
    const after = read(
      write(base, run({ today: "2026-12-03", regular: outcome({ products: [regular("1", 1.5, "/p/z1")] }), wanted }))
        .text,
    );
    expect(after.offers).toHaveLength(6);
    expect(after.header.fetched).toBe(`${TODAY}T14:05`);
    expect(after.header.week).toEqual(WEEK);
    expect(after.header.attempt?.day).toBe("2026-12-03");
  });
  it("remembers misses and forgets one that was asked again", () => {
    const a = write(base, run({ regular: outcome({ misses: ["milch"] }), wanted }));
    expect(read(a.text).header.misses).toEqual([{ key: "milch", day: TODAY }]);
    const b = write(
      a.text,
      run({ today: "2026-12-04", regular: outcome({ products: [regular("1", 1.5, "/p/z1")] }), wanted: [wanted[1]] }),
    );
    expect(read(b.text).header.misses).toEqual([]);
  });
  it("drops regular rows after 180 days and misses after 30", () => {
    const old = write(
      base,
      run({
        today: "2026-05-01",
        regular: outcome({ products: [regular("1", 1, "/p/z1")], misses: ["milch"] }),
        wanted,
      }),
    ).text;
    const c = read(write(old, run({ offers: outcome({ products: many(6), week: WEEK }) })).text);
    expect(c.regular).toEqual([]);
    expect(c.header.misses).toEqual([]);
  });
  it("a row without a price is not written", () => {
    const bad: FetchedProduct = { id: "9", title: "Nichts", kind: "regular", page: "/p/n" };
    const c = read(write(base, run({ regular: outcome({ products: [bad] }), wanted })).text);
    expect(c.regular).toEqual([]);
  });
  it("a refusal in the regular run records blocked and writes no rows at all, not even the offers that worked (ADR Errors)", () => {
    const before = write("", run({ offers: outcome({ products: many(6), week: WEEK }) })).text;
    const m = write(
      before,
      run({
        today: "2026-12-09",
        offers: outcome({ products: many(8).map((p) => ({ ...p, id: `n${p.id}` })), week: WEEK }),
        regular: outcome({ status: "blocked" }),
        wanted,
      }),
    );
    expect(m.m.entry.outcome.status).toBe("blocked");
    expect(m.m.entry).toMatchObject({ offers: 0, regular: 0 });
    const c = read(m.text);
    expect(c.offers.map((o) => o.id)).toEqual(read(before).offers.map((o) => o.id));
    expect(c.header.attempt).toEqual({ day: "2026-12-09", result: "blocked" });
    expect(c.header.fetched).toBe(`${TODAY}T14:05`);
  });
  it("an offer id and a regular id of the same article do not collide", () => {
    const c = read(
      write(
        "",
        run({
          offers: outcome({ products: [...many(5), offer("77", 1)], week: WEEK }),
          regular: outcome({ products: [regular("77", 2, "/p/77")] }),
          wanted,
        }),
      ).text,
    );
    expect(c.offers.some((o) => o.id === "77")).toBe(true);
    expect(c.regular.some((r) => r.id === "r-77")).toBe(true);
  });
});

describe("another store, a damaged note, a foreign one", () => {
  const base = write("", run({ offers: outcome({ products: many(6), week: WEEK }) })).text;
  it("rows of another market are not kept", () => {
    const m = { chain: "penny" as const, id: "1", label: "x", region: "3321" };
    const penny = chainOf("penny")!;
    const after = write(base, run({ chain: penny, market: m, offers: outcome({ products: many(5), week: WEEK }) }));
    expect(read(after.text).header).toMatchObject({ chain: "penny", market: "1", region: "3321" });
  });
  it("a damaged note of ours keeps its valid regular rows and loses the offers", () => {
    const withRegular = write(
      base,
      run({ regular: outcome({ products: [regular("1", 1.5, "/p/z1")] }), wanted: [{ key: "z", name: "Zwiebeln" }] }),
    ).text;
    const damaged = withRegular.replace("offers: 6", "offers: 99");
    expect(parseCatalog(damaged).ok).toBe(false);
    const after = read(
      write(damaged, run({ offers: outcome({ products: many(6).map((p) => ({ ...p, id: `q${p.id}` })), week: WEEK }) }))
        .text,
    );
    expect(after.regular.map((r) => r.id)).toEqual(["r-1"]);
    expect(after.offers.every((o) => o.id.startsWith("q"))).toBe(true);
  });
  it("combine takes the worst status", () => {
    expect(combine(["ok", "blocked"])).toBe("blocked");
    expect(combine(["ok", "partial"])).toBe("partial");
    expect(combine([undefined, "ok"])).toBe("ok");
    expect(combine(["offline", "changed"])).toBe("changed");
  });
});

describe("a cut or partial offers result", () => {
  const first = write("", run({ offers: outcome({ products: many(6), week: WEEK }) })).text;
  const NEXT = { from: "2026-12-07", until: "2026-12-13" };
  const cut = (n: number, over: Partial<ChainRun> = {}) =>
    run({
      today: "2026-12-08",
      stamp: "2026-12-08T09:00",
      offers: outcome({
        status: "partial",
        products: many(n).map((p) => ({ ...p, id: `c${p.id}`, from: NEXT.from, until: NEXT.until })),
        week: NEXT,
      }),
      offersCut: true,
      ...over,
    });
  it("a cut result with a few rows is used, but not written as a fetch: the next tap reads the offers again", () => {
    const after = read(write(first, cut(2)).text);
    expect(after.offers).toHaveLength(2);
    expect(after.header.week).toEqual(NEXT);
    expect(after.header.fetched).toBeUndefined();
    expect(offersFresh(after.header, "2026-12-08")).toBe(false);
    expect(planStore(aldi, after, [], "2026-12-08").offers).toBe(true);
  });
  it("a cut result without rows plus regular rows leaves the offers and their header alone", () => {
    const m = write(
      first,
      cut(0, {
        regular: outcome({ products: [regular("1", 1.5, "/p/z1")] }),
        wanted: [{ key: "z", name: "Zwiebeln" }],
      }),
    );
    const c = read(m.text);
    expect(c.offers.map((o) => o.id)).toEqual(read(first).offers.map((o) => o.id));
    expect(c.header).toMatchObject({ fetched: `${TODAY}T14:05`, week: WEEK, baseline: 6 });
    expect(c.regular.map((r) => r.id)).toEqual(["r-1"]);
    expect(m.m.entry.offers).toBe(0);
  });
  it("a cut result never replaces offers that are still fresh (fetch again, then cancel)", () => {
    const fresh = run({ today: "2026-12-02" });
    const m = write(first, {
      ...fresh,
      offers: outcome({ status: "partial", products: many(2), week: WEEK }),
      offersCut: true,
    });
    expect(read(m.text).offers).toHaveLength(6);
  });
  it("a partial result for another reason (a page that was not read, a note) is a fetch like an ok one", () => {
    const m = write("", run({ offers: outcome({ status: "partial", products: many(6), week: WEEK, note: "x" }) }));
    expect(read(m.text).header.fetched).toBe(`${TODAY}T14:05`);
  });
});

describe("a market with another region", () => {
  const penny = chainOf("penny")!;
  const at = (region: string, over: Partial<ChainRun> = {}) =>
    run({ chain: penny, market: { chain: "penny", id: "m1", label: "x", region }, ...over });
  const earlier = (): FetchedProduct => ({ ...offer("e1", 1), earlier: 2 });
  it("keeps the regular and earlier rows and the misses, and starts the offers anew", () => {
    const a = write(
      "",
      at("3321", {
        offers: outcome({ products: [...many(5), earlier()], week: WEEK }),
        regular: outcome({ products: [regular("1", 1.5, "/p/z1")], misses: ["milch"] }),
        wanted: [
          { key: "z", name: "Zwiebeln" },
          { key: "milch", name: "Milch" },
        ],
      }),
    ).text;
    expect(
      read(a)
        .regular.map((r) => r.id)
        .sort(),
    ).toEqual(["e-e1", "r-1"]);
    const b = write(a, at("4410", { today: "2026-12-03", regular: outcome({ status: "blocked" }) }));
    const c = read(b.text);
    expect(c.regular.map((r) => r.id).sort()).toEqual(["e-e1", "r-1"]);
    expect(c.header).toMatchObject({ market: "m1", region: "4410", misses: [{ key: "milch", day: TODAY }] });
    expect(c.header.fetched).toBeUndefined();
    expect(c.offers).toEqual([]);
    const fresh = write(a, at("4410", { offers: outcome({ products: many(5), week: WEEK }) }));
    expect(read(fresh.text).header.baseline).toBe(5);
  });
  it("another market of the same chain keeps the regular rows, the misses and the unlisted markets too (D1), only the offers go", () => {
    const first = at("3321", {
      offers: outcome({ products: [...many(5), earlier()], week: WEEK }),
      regular: outcome({ products: [regular("1", 1.5, "/p/z1")], misses: ["milch"] }),
      wanted: [{ key: "milch", name: "Milch" }],
      unlisted: ["gone9"],
    });
    const a = write("", first).text;
    const m2 = run({ chain: penny, market: { chain: "penny", id: "m2", label: "y", region: "3321" } });
    const kept = currentCatalog(a, penny, m2.market);
    expect(kept?.offers).toEqual([]);
    expect(kept?.regular.map((r) => r.id).sort()).toEqual(["e-e1", "r-1"]);
    expect(kept?.header).toMatchObject({
      misses: [{ key: "milch", day: TODAY }],
      unlisted: [{ id: "gone9", day: TODAY }],
      format: "chain",
    });
    expect(kept?.header.market).toBeUndefined();
    const next = read(write(a, { ...m2, today: "2026-12-03" }).text);
    expect(next.header.market).toBe("m2");
    expect(next.regular).toHaveLength(2);
  });
  it("the regions of the markets stay in the note across runs and a change of market; the run's market is added", () => {
    const a = write("", at("3321", { offers: outcome({ products: many(5), week: WEEK }) })).text;
    expect(read(a).header.regions).toEqual([{ id: "m1", region: "3321" }]);
    const m2 = run({
      chain: penny,
      market: { chain: "penny", id: "m2", label: "y", region: "3322", nextRegion: "3323" },
    });
    expect(currentCatalog(a, penny, m2.market)?.header.regions).toEqual([{ id: "m1", region: "3321" }]);
    const b = write(a, { ...m2, offers: outcome({ products: many(5), week: WEEK }) }).text;
    expect(read(b).header.regions).toEqual([
      { id: "m1", region: "3321" },
      { id: "m2", region: "3322", nextRegion: "3323" },
    ]);
  });
  it("Lidl: another market of the same region keeps the offers and the flyer; one of another region starts the flyer anew", () => {
    const lidl = chainOf("lidl")!;
    const at901 = run({ chain: lidl, market: { chain: "lidl", id: "DE90001", label: "x", region: "901" } });
    const a = write("", at901).text;
    const same = { chain: "lidl" as const, id: "DE90002", label: "y", region: "901" };
    expect(currentCatalog(a, lidl, same)?.header.market).toBe("DE90001");
    expect(currentCatalog(a, lidl, { ...same, region: "902" })?.header.market).toBeUndefined();
  });
  it("another chain's note starts again", () => {
    const a = write("", at("3321", { offers: outcome({ products: many(5), week: WEEK }) })).text;
    expect(currentCatalog(a, aldi, null)).toBeUndefined();
  });
});
