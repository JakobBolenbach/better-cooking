import { describe, expect, it } from "vitest";
import { fetchKauflandOffers, kaufland, OFFERS_PATH, parseOffers, storeOffersPath } from "../../src/chains/kaufland";
import { FetchFailure, type Market } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { NEXT, normalWeek, offersPage, storeList, storeListPeriods, WEEK, type FixtureOffer } from "./kauflandFixtures";

const ORIGIN = "https://filiale.kaufland.de";
const market: Market = { chain: "kaufland", id: "DE1234", label: "Kaufland Beispielstadt" };
const aisle = (offers: FixtureOffer[], name = "03_Molkereiprodukte__Fette") => offersPage([{ name, offers }]);
const one = (o: FixtureOffer) => parseOffers(aisle([o]))!.products[0];

describe("parseOffers", () => {
  const read = parseOffers(normalWeek())!;

  it("reads the food offers, drops non-food aisles and merges an offer listed twice", () => {
    expect(read.seen).toBe(6);
    expect(read.products.map((p) => p.id)).toEqual(["00100001", "00100004", "00100002", "00100003"]);
    expect(read.numbers.has("00100009")).toBe(true);
    expect(read.implausible).toBe(0);
    expect(read.week).toEqual(WEEK);
  });

  it("reads the facts of an offer and nothing else", () => {
    expect(read.products[0]).toEqual({
      id: "00100001",
      klNr: "00100001",
      title: "Beispiel-Orangen",
      price: 2.49,
      sizeText: "je 1,5-kg-Netz",
      unitPriceText: "1,66 EUR/kg",
      from: WEEK.from,
      until: WEEK.until,
      earlier: 3.49,
      category: "Obst, Gemüse, Pflanzen",
      kind: "offer",
    });
  });

  it("takes the brand from the title when there is a subtitle, and the card price as app price", () => {
    expect(read.products[2]).toMatchObject({
      title: "Haferdrink Probe",
      brand: "FANTASIA",
      price: 1.79,
      appPrice: 1.66,
      earlier: 2.55,
    });
  });

  it("keeps an offer with price 0 as an app-only offer", () => {
    expect(read.products[1]).toMatchObject({ appPrice: 0.29, earlier: 0.49, sizeText: "je Stück" });
    expect(read.products[1]).not.toHaveProperty("price");
  });

  it("never takes a UVP as the earlier price", () => {
    expect(
      one({ klNr: "00200001", title: "Beispiel", price: 1.5, formattedOldPrice: "UVP 2.00" }).earlier,
    ).toBeUndefined();
  });

  it("drops an earlier price that is not above the price, and a card price that is not below it", () => {
    const p = one({
      klNr: "00200002",
      title: "Beispiel",
      price: 1.5,
      formattedOldPrice: "1.20",
      loyaltyFormattedPrice: "1.50*",
    });
    expect(p.earlier).toBeUndefined();
    expect(p.appPrice).toBeUndefined();
  });

  it("drops the card prefix of the pack and a bare 'je'", () => {
    expect(one({ klNr: "00200003", title: "A", price: 1, unit: "*Mit Kaufland Card je 500-g-Packg." }).sizeText).toBe(
      "je 500-g-Packg.",
    );
    expect(one({ klNr: "00200004", title: "A", price: 1, unit: "je" }).sizeText).toBeUndefined();
    expect(one({ klNr: "00200005", title: "A", price: 1, unit: "*Mit Kaufland Card je" }).sizeText).toBeUndefined();
  });

  it("falls back to the detail title and drops an offer without any name", () => {
    expect(one({ klNr: "00200006", title: null, detailTitle: "Nur Detailname", price: 1 }).title).toBe(
      "Nur Detailname",
    );
    expect(parseOffers(aisle([{ klNr: "00200007", title: null, price: 1 }]))!.products).toEqual([]);
  });

  it("gives a second period of the same article its own id", () => {
    const p = parseOffers(
      aisle([
        { klNr: "00300001", title: "A", price: 1 },
        { klNr: "00300001", title: "A", price: 0.8, salesFrom: "2027-02-04" },
      ]),
    )!;
    expect(p.products.map((x) => x.id)).toEqual(["00300001", "00300001-2027-02-04"]);
  });

  it("drops an article that sits in a non-food aisle anywhere, and non-food titles in mixed aisles", () => {
    const html = offersPage([
      {
        name: "135_Foodknueller",
        offers: [
          { klNr: "00400001", title: "X", subtitle: "Voll-Waschmittel", price: 5 },
          { klNr: "00400002", title: "Beispiel-Apfel", price: 1 },
          { klNr: "00400003", title: "Y", subtitle: "Orchidee im Übertopf", price: 4 },
        ],
      },
      { name: "09_Drogerie__Tiernahrung", offers: [{ klNr: "00400002", title: "Beispiel-Apfel", price: 1 }] },
    ]);
    expect(parseOffers(html)!.products).toEqual([]);
  });

  it("marks next week's offers as preview and keeps only food packs among them", () => {
    const html = offersPage([
      { name: "02_Obst__Gemuese__Pflanzen", offers: [{ klNr: "00500001", title: "Jetzt", price: 1 }] },
      {
        name: "Vorwerbung",
        displayName: "Nächste Woche",
        offers: [
          {
            klNr: "00500002",
            title: "Später-Joghurt",
            price: 0.5,
            unit: "je 150-g-Becher",
            salesFrom: NEXT.from,
            salesTo: NEXT.until,
          },
          { klNr: "00500003", title: "Mütze", price: 5, unit: "je", salesFrom: NEXT.from, salesTo: NEXT.until },
          {
            klNr: "00500004",
            title: "Socken",
            price: 5,
            unit: "je 3-St.-Packg.",
            salesFrom: NEXT.from,
            salesTo: NEXT.until,
          },
        ],
      },
    ]);
    const p = parseOffers(html)!;
    expect(p.products.map((x) => [x.id, x.preview])).toEqual([
      ["00500001", undefined],
      ["00500002", true],
    ]);
    expect(p.week).toEqual({ from: WEEK.from, until: WEEK.until });
  });

  it("takes a preview row of an article that is also on offer this week under its first day", () => {
    const html = offersPage([
      { name: "02_Obst__Gemuese__Pflanzen", offers: [{ klNr: "00510001", title: "A", price: 1 }] },
      {
        name: "Vorwerbung",
        offers: [{ klNr: "00510001", title: "A", price: 0.9, salesFrom: NEXT.from, salesTo: NEXT.until }],
      },
    ]);
    expect(parseOffers(html)!.products.map((x) => [x.id, x.preview])).toEqual([
      ["00510001", undefined],
      [`00510001-${NEXT.from}`, true],
    ]);
  });

  it("takes the week from the most common last day, not from a long-running offer", () => {
    const html = aisle([
      { klNr: "00600001", title: "A", price: 1 },
      { klNr: "00600002", title: "B", price: 1 },
      { klNr: "00600003", title: "C", price: 1, salesFrom: "2027-02-04" },
      { klNr: "00600004", title: "D", price: 1, salesTo: "2027-03-31" },
    ]);
    expect(parseOffers(html)!.week).toEqual(WEEK);
  });

  it("returns null for a page without the offer state, and for the wrong component", () => {
    expect(parseOffers("<html><body>nothing</body></html>")).toBeNull();
    expect(parseOffers(offersPage([], { component: "StoreTemplate" }))).toBeNull();
    expect(parseOffers(offersPage([]))!.products).toEqual([]);
  });

  it("counts implausible prices of food offers, not those of dropped non-food", () => {
    const html = offersPage([
      {
        name: "03_Molkereiprodukte__Fette",
        offers: [
          { klNr: "00700001", title: "A", price: 99999 },
          { klNr: "00700002", title: "B", price: -1 },
          { klNr: "00700003", title: "C", price: 0 },
          { klNr: "00700004", title: "D", price: "2.49" },
          { klNr: "00700005", title: "E", price: 1 },
        ],
      },
      { name: "11_Heim__Haus", offers: [{ klNr: "00700006", title: "F", price: 99999 }] },
    ]);
    const p = parseOffers(html)!;
    expect(p.products.map((x) => x.id)).toEqual(["00700005"]);
    expect(p.implausible).toBe(4);
  });

  it("drops invalid days and article numbers", () => {
    const html = aisle([
      {
        klNr: "00800001",
        title: "A",
        price: 1,
        salesFrom: "2027-02-31",
        salesTo: "2027-02-06",
        ...{ dateFrom: "x", dateTo: "y" },
      },
      { klNr: "../x", title: "B", price: 1 },
      { klNr: "00800003", title: "C", price: 1, salesFrom: "2027-02-06", salesTo: "2027-02-01" },
    ]);
    expect(parseOffers(html)!.products).toEqual([]);
  });
});

describe("fetchKauflandOffers", () => {
  const table = (list: string, page = normalWeek()) => ({ [OFFERS_PATH]: page, [storeOffersPath("DE1234")]: list });

  it("tells the bar its two requests: one follows the page, none the list (#393)", async () => {
    const { get, calls } = fakeGet(table(storeList(["00100001"])), ORIGIN);
    await fetchKauflandOffers(market, get);
    expect(calls.map((c) => c.options?.ahead)).toEqual([1, 0]);
  });

  it("keeps the offers of the store and reads exactly the page and the store's list", async () => {
    const { get, calls } = fakeGet(
      table(storeList(["00100001", "00100002", "00100003", "00100004", "00100009"])),
      ORIGIN,
    );
    const out = await fetchKauflandOffers(market, get);
    expect(out.status).toBe("ok");
    expect(out.products.map((p) => p.id)).toEqual(["00100001", "00100004", "00100002", "00100003"]);
    expect(out.products[0]).not.toHaveProperty("klNr");
    expect(out.week).toEqual(WEEK);
    expect(out.urls).toEqual([`${ORIGIN}${OFFERS_PATH}`, `${ORIGIN}/.kloffers.storeName=DE1234.json`]);
    expect(calls.map((c) => c.url)).toEqual(out.urls);
  });

  it("leaves out offers that are not in the store's list", async () => {
    const { get } = fakeGet(table(storeList(["00100003"])), ORIGIN);
    const out = await fetchKauflandOffers(market, get);
    expect(out.products.map((p) => p.id)).toEqual(["00100003"]);
  });

  it("is ok and counts the store's offers that the page lacks in the note (the normal state, not partial)", async () => {
    const { get } = fakeGet(table(storeList(["00100003", "00999991", "00999992"])), ORIGIN);
    const out = await fetchKauflandOffers(market, get);
    expect(out.status).toBe("ok");
    expect(out.note).toContain("2 regional offers");
    expect(out.products).toHaveLength(1);
  });

  it("keeps an article only for the period the store lists it in", async () => {
    const page = offersPage([
      {
        name: "02_Obst__Gemuese__Pflanzen",
        offers: [
          { klNr: "00110001", title: "Diese Woche", price: 1 },
          { klNr: "00110001", title: "Naechste Woche", price: 0.8, salesFrom: NEXT.from, salesTo: NEXT.until },
        ],
      },
    ]);
    const only = (entries: { klNr: string; from: string; until: string }[]) =>
      fetchKauflandOffers(market, fakeGet(table(storeListPeriods(entries), page), ORIGIN).get);
    const now = await only([{ klNr: "00110001", ...WEEK }]);
    expect(now.products.map((p) => [p.price, p.from])).toEqual([[1, WEEK.from]]);
    const next = await only([{ klNr: "00110001", ...NEXT }]);
    expect(next.products.map((p) => [p.price, p.from])).toEqual([[0.8, NEXT.from]]);
    const both = await only([
      { klNr: "00110001", ...WEEK },
      { klNr: "00110001", ...NEXT },
    ]);
    expect(both.products).toHaveLength(2);
  });

  it("does not count dropped non-food as missing", async () => {
    const { get } = fakeGet(table(storeList(["00100003", "00100009"])), ORIGIN);
    expect((await fetchKauflandOffers(market, get)).status).toBe("ok");
  });

  it("asks for a store: no market, another chain's market or a malformed id make no request", async () => {
    const { get, calls } = fakeGet(table(storeList([])), ORIGIN);
    for (const m of [
      null,
      { ...market, chain: "penny" as const },
      { ...market, id: "DE1/../x" },
      { ...market, id: "1234" },
    ]) {
      const out = await fetchKauflandOffers(m, get);
      expect(out.status).toBe("error");
      expect(out.products).toEqual([]);
    }
    expect(calls).toEqual([]);
  });

  it("says changed for a page without offer data, an unknown store and no food offers", async () => {
    const noData = fakeGet({ [OFFERS_PATH]: "<html>new design</html>" }, ORIGIN);
    expect((await fetchKauflandOffers(market, noData.get)).status).toBe("changed");
    expect(noData.calls).toHaveLength(1);
    const unknown = fakeGet({ [OFFERS_PATH]: normalWeek() }, ORIGIN);
    expect((await fetchKauflandOffers(market, unknown.get)).status).toBe("changed");
    const none = fakeGet(table(storeList(["00999999"])), ORIGIN);
    const out = await fetchKauflandOffers(market, none.get);
    expect(out.status).toBe("changed");
    expect(out.products).toEqual([]);
  });

  it("says changed when too many prices are implausible", async () => {
    const page = aisle([1, 2, 3, 4, 5].map((n) => ({ klNr: `0010000${n}`, title: `P${n}`, price: n < 3 ? 99999 : 1 })));
    const { get } = fakeGet(table(storeList(["00100001", "00100003", "00100004", "00100005"]), page), ORIGIN);
    expect((await fetchKauflandOffers(market, get)).status).toBe("changed");
  });

  it("turns a refusal into blocked without rows, and never retries", async () => {
    const { get, calls } = fakeGet({ [OFFERS_PATH]: new FetchFailure("blocked", "no") }, ORIGIN);
    const out = await fetchKauflandOffers(market, get);
    expect(out.status).toBe("blocked");
    expect(out.products).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it("turns a failure of the second request into the outcome with no rows", async () => {
    const { get } = fakeGet(
      { [OFFERS_PATH]: normalWeek(), [storeOffersPath("DE1234")]: new FetchFailure("timeout", "slow") },
      ORIGIN,
    );
    const out = await fetchKauflandOffers(market, get);
    expect(out.status).toBe("offline");
    expect(out.products).toEqual([]);
  });

  it("ends partial without rows when the limit hits before the store's list (nothing to replace)", async () => {
    const { get } = fakeGet(
      { [OFFERS_PATH]: normalWeek(), [storeOffersPath("DE1234")]: new FetchFailure("limit", "spent") },
      ORIGIN,
    );
    const out = await fetchKauflandOffers(market, get);
    expect(out.status).toBe("partial");
    expect(out.products).toEqual([]);
  });

  it("is the Kaufland chain: its own host only, a market needed", () => {
    expect(kaufland).toMatchObject({
      id: "kaufland",
      hosts: ["filiale.kaufland.de"],
      needsMarket: true,
      parser: "kaufland@1",
    });
    expect("fetchRegular" in kaufland).toBe(false);
  });
});
