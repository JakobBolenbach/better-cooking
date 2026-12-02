import { describe, expect, it } from "vitest";
import { currentWeek, fetchGlobusOffers, flyerState, OFFERS_PATH, parseOffers } from "../../src/chains/globusOffers";
import { FetchFailure, type Market } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { FOOD_PAGE, flyer, normalFlyer } from "./globusFixtures";

const WWW = "https://www.globus.de";
const MARKET: Market = { chain: "globus", id: "mus/musterstadt", label: "Musterstadt" };

describe("parseOffers", () => {
  const read = parseOffers(normalFlyer())!;

  it("keeps each food article once, whatever the number of hotspots", () => {
    expect(read.products.map((p) => p.id)).toEqual(["9001", "9002", "9003", "9004"]);
    expect(read.seen).toBe(6);
    expect(read.implausible).toBe(0);
  });

  it("reads the facts of an article", () => {
    expect(read.products[0]).toEqual({
      id: "9001",
      title: "Beispiel-Haferflocken",
      price: 1.29,
      sizeText: "500 g",
      unitPriceText: "2,58 EUR/kg",
      from: "2026-12-07",
      until: "2026-12-12",
      earlier: 1.59,
      category: FOOD_PAGE,
      kind: "offer",
    });
  });

  it("decodes entities and finds the unit price behind a remark", () => {
    expect(read.products[1]).toMatchObject({ title: "Probierkäse überbacken", unitPriceText: "16,60 EUR/kg" });
  });

  it("never takes a suggested price (an asterisk) as the earlier price", () => {
    expect(read.products[2]).toMatchObject({ price: 0.99, sizeText: "je 1 l" });
    expect(read.products[2].earlier).toBeUndefined();
  });

  it("drops non-food pages, from-prices (ab) and keeps an article whose first page is non-food", () => {
    expect(read.products.some((p) => p.id === "9101" || p.id === "9005")).toBe(false);
    const both = parseOffers(
      flyer([
        { name: "Spielwaren2", articles: [{ id: "1", title: "Beispiel-Haferbrei", price: "1,10 €" }] },
        { name: FOOD_PAGE, articles: [{ id: "1", title: "Beispiel-Haferbrei", price: "1,10 €" }] },
      ]),
    )!;
    expect(both.products.map((p) => p.id)).toEqual(["1"]);
  });

  it("gives the offer week from the days of the rows, not from longer offers", () => {
    expect(read.ranges).toEqual([{ from: "2026-12-07", until: "2026-12-12" }]);
  });

  it("drops rows without a price and counts implausible ones once per article", () => {
    const r = parseOffers(
      flyer([
        {
          name: FOOD_PAGE,
          articles: [
            { id: "1", title: "Ohne Preis", price: "" },
            { id: "2", title: "Zu teuer", price: "99999,00 €" },
            { id: "3", title: "Kein Preis", price: "gratis" },
            { id: "4", title: "Gut", price: "1,00 €" },
          ],
        },
      ]),
    )!;
    expect(r.products.map((p) => p.id)).toEqual(["4"]);
    expect(r.implausible).toBe(2);
  });

  it("counts a row without two real days as unreadable instead of keeping an offer that never ends", () => {
    const r = parseOffers(
      flyer([
        {
          name: FOOD_PAGE,
          articles: [
            { id: "1", title: "A", price: "1,00 €", begin: "2026-02-31", end: "x" },
            { id: "2", title: "B", price: "1,00 €", begin: "2026-12-12", end: "2026-12-07" },
            { id: "3", title: "C", price: "1,00 €" },
          ],
        },
      ]),
    )!;
    expect(r.products.map((p) => p.id)).toEqual(["3"]);
    expect(r.implausible).toBe(2);
  });

  it("is null for anything that is not the flyer file", () => {
    expect(parseOffers("<html></html>")).toBeNull();
    expect(parseOffers("{}")).toBeNull();
    expect(parseOffers('{"pages":"x"}')).toBeNull();
    expect(parseOffers("")).toBeNull();
  });

  it("returns nothing a note could be broken with (hostile fixtures)", () => {
    const evil = parseOffers(
      flyer([
        {
          name: FOOD_PAGE,
          articles: [
            {
              id: "7",
              title:
                "<script>alert(1)</script>Tomaten | [[Link]]\n# Kopf" +
                String.fromCharCode(0, 0x202e) +
                "x".repeat(300),
              price: "1,00 €",
              menge: "je <b>5</b> kg\r\n- Punkt",
              subtitle: "1 kg = 1,00\n## x",
            },
            { id: "8\n- Market: x", title: "Zweite", price: "1,00 €" },
          ],
        },
      ]),
    )!;
    expect(evil.products.map((p) => p.id)).toEqual(["7"]);
    for (const p of evil.products) {
      for (const field of [p.id, p.title, p.sizeText ?? "", p.unitPriceText ?? ""]) {
        expect(field).not.toMatch(/[<>]/);
        expect([...field].some((c) => (c.codePointAt(0) ?? 0) < 0x20 || c === String.fromCharCode(0x202e))).toBe(false);
      }
      expect(p.title.length).toBeLessThanOrEqual(120);
    }
    expect(evil.products[0].title).toContain("[[Link]]");
  });
});

describe("currentWeek", () => {
  const r = [
    { from: "2026-12-07", until: "2026-12-12" },
    { from: "2026-12-08", until: "2026-12-13" },
  ];
  it("spans the ranges that cover the day, and is none when no range does or the day is not a day", () => {
    expect(currentWeek(r, "2026-12-09")).toEqual({ from: "2026-12-07", until: "2026-12-13" });
    expect(currentWeek(r, "2026-12-14")).toBeUndefined();
    expect(currentWeek(r, "2026-12-06")).toBeUndefined();
    expect(currentWeek(r, "x")).toBeUndefined();
    expect(currentWeek([], "2026-12-09")).toBeUndefined();
  });
});

describe("flyerState", () => {
  const r = [{ from: "2026-11-30", until: "2026-12-05" }];
  it("is current inside the week, gap on the two days after it, upcoming before it, stale only when old or not understood", () => {
    expect(flyerState(r, "2026-12-05").state).toBe("current");
    expect(flyerState(r, "2026-12-06")).toEqual({ state: "gap", week: r[0] });
    expect(flyerState(r, "2026-12-07").state).toBe("gap");
    expect(flyerState(r, "2026-12-08").state).toBe("stale");
    expect(flyerState(r, "2026-11-29")).toEqual({ state: "upcoming", week: r[0] });
    expect(flyerState(r, "2026-11-23").state).toBe("upcoming");
    expect(flyerState(r, "2026-11-20").state).toBe("stale");
    expect(flyerState(r, "x").state).toBe("stale");
    expect(flyerState([], "2026-12-06").state).toBe("stale");
  });

  it("takes a shorter holiday week as current on every day it covers", () => {
    const holiday = [{ from: "2026-12-21", until: "2026-12-24" }];
    expect(flyerState(holiday, "2026-12-24").state).toBe("current");
    expect(flyerState(holiday, "2026-12-26").state).toBe("gap");
  });
});

describe("fetchGlobusOffers", () => {
  const path = OFFERS_PATH("mus");

  it("reads the store's flyer with one request and gives the week", async () => {
    const { get, calls } = fakeGet({ [path]: normalFlyer() }, WWW);
    const out = await fetchGlobusOffers(MARKET, get, "2026-12-08");
    expect(out.status).toBe("ok");
    expect(out.products).toHaveLength(4);
    expect(out.week).toEqual({ from: "2026-12-07", until: "2026-12-12" });
    expect(calls.map((c) => c.url)).toEqual([`${WWW}/faltblatt_online/aktuelle_woche/mus/pageitems.json`]);
    expect(out.urls).toEqual([calls[0].url]);
  });

  it("builds no address from a market id of another shape", async () => {
    const { get, calls } = fakeGet({}, WWW);
    for (const id of ["../../etc", "mus/x\n", "", "mus"]) {
      const out = await fetchGlobusOffers({ ...MARKET, id }, get, "2026-12-08");
      expect(out.status).toBe("error");
      expect(out.products).toEqual([]);
    }
    expect((await fetchGlobusOffers(null, get, "2026-12-08")).status).toBe("error");
    expect(calls).toEqual([]);
  });

  it("is changed for a flyer that is not there, is not the file, or has no food", async () => {
    expect((await fetchGlobusOffers(MARKET, fakeGet({}, WWW).get, "2026-12-08")).status).toBe("changed");
    expect((await fetchGlobusOffers(MARKET, fakeGet({ [path]: "<html>" }, WWW).get, "2026-12-08")).status).toBe(
      "changed",
    );
    const toys = flyer([{ name: "Spielwaren1", articles: [{ id: "1", title: "A", price: "1,00 €" }] }]);
    expect((await fetchGlobusOffers(MARKET, fakeGet({ [path]: toys }, WWW).get, "2026-12-08")).status).toBe("changed");
  });

  it("is changed when more than a tenth of the prices are not plausible", async () => {
    const articles = [1, 2, 3].map((n) => ({ id: `${n}`, title: `A${n}`, price: n === 1 ? "9999,00 €" : "1,00 €" }));
    const out = await fetchGlobusOffers(
      MARKET,
      fakeGet({ [path]: flyer([{ name: FOOD_PAGE, articles }]) }, WWW).get,
      "2026-12-08",
    );
    expect(out.status).toBe("changed");
    expect(out.products).toEqual([]);
  });

  it("turns a refusal into blocked without rows and never retries", async () => {
    const { get, calls } = fakeGet({ [path]: new FetchFailure("blocked", "403") }, WWW);
    const out = await fetchGlobusOffers(MARKET, get, "2026-12-08");
    expect(out).toMatchObject({ status: "blocked", products: [] });
    expect(calls).toHaveLength(1);
  });

  it("is ok with last week's rows and its week on a Sunday and on a Monday morning (the flyer ends on Saturday)", async () => {
    for (const day of ["2026-12-13", "2026-12-14"]) {
      const out = await fetchGlobusOffers(MARKET, fakeGet({ [path]: normalFlyer() }, WWW).get, day);
      expect(out.status).toBe("ok");
      expect(out.products).toHaveLength(4);
      expect(out.week).toEqual({ from: "2026-12-07", until: "2026-12-12" });
      expect(out.note).toContain("last week's flyer");
    }
    const sat = await fetchGlobusOffers(MARKET, fakeGet({ [path]: normalFlyer() }, WWW).get, "2026-12-12");
    expect(sat.status).toBe("ok");
    expect(sat.note).toBeUndefined();
  });

  it("is ok with next week's rows marked as a preview when the file is switched before Monday (Saturday evening, Sunday)", async () => {
    const out = await fetchGlobusOffers(MARKET, fakeGet({ [path]: normalFlyer() }, WWW).get, "2026-12-06");
    expect(out.status).toBe("ok");
    expect(out.products).toHaveLength(4);
    expect(out.products.every((p) => p.preview === true)).toBe(true);
    expect(out.week).toEqual({ from: "2026-12-07", until: "2026-12-12" });
    expect(out.note).toContain("next week");
    const current = await fetchGlobusOffers(MARKET, fakeGet({ [path]: normalFlyer() }, WWW).get, "2026-12-08");
    expect(current.products.some((p) => p.preview)).toBe(false);
  });

  it("is changed, with no rows and no guessed week, for a file older than the weekend gap", async () => {
    const out = await fetchGlobusOffers(MARKET, fakeGet({ [path]: normalFlyer() }, WWW).get, "2026-12-15");
    expect(out.status).toBe("changed");
    expect(out.products).toEqual([]);
    expect(out.week).toBeUndefined();
  });

  it("is changed when no date of the flyer can be read, whatever the day", async () => {
    const articles = [1, 2, 3].map((n) => ({
      id: `${n}`,
      title: `A${n}`,
      price: "1,00 €",
      begin: "7.12.",
      end: "12.12.",
    }));
    const f = flyer([{ name: FOOD_PAGE, articles }]);
    const out = await fetchGlobusOffers(MARKET, fakeGet({ [path]: f }, WWW).get, "2026-12-09");
    expect(out).toMatchObject({ status: "changed", products: [] });
  });

  it("drops a row that is not part of this week, so every row overlaps the week", async () => {
    const f = flyer([
      {
        name: FOOD_PAGE,
        articles: [
          { id: "1", title: "Diese Woche", price: "1,00 €" },
          { id: "2", title: "Schon vorbei", price: "1,00 €", begin: "2026-11-30", end: "2026-12-05" },
          { id: "3", title: "Spaeter", price: "1,00 €", begin: "2026-12-14", end: "2026-12-19" },
          { id: "4", title: "Lang", price: "1,00 €", begin: "2026-12-01", end: "2026-12-24" },
        ],
      },
    ]);
    const out = await fetchGlobusOffers(MARKET, fakeGet({ [path]: f }, WWW).get, "2026-12-09");
    expect(out.products.map((p) => p.id)).toEqual(["1", "4"]);
    expect(out.week).toEqual({ from: "2026-12-07", until: "2026-12-12" });
  });
});
