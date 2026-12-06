import { describe, expect, it } from "vitest";
import { createFristo, fristo, readMarketPage } from "../../src/chains/fristo";
import { canonicalSlug, detailPath, marketIdOf, parseMarketId } from "../../src/chains/fristoData";
import { findFristoMarkets, parseFristoMarkets, scanRows } from "../../src/chains/fristoMarkets";
import { parseMarketPage } from "../../src/chains/fristoPage";
import { germanDay } from "../../src/chains/common";
import { boxText, euroText } from "../../src/chains/fristoText";
import { FetchFailure, PageChanged, type Market } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { finderPage, HIGHLIGHTS, MARKETS, marketPage } from "./fristoFixtures";

const ORIGIN = "https://www.fristo.de";
const TODAY = "2026-12-02";
const FINDER = "/angebote-maerkte/marktfinder/";
const PAGE = (slug: string): string => `/angebote-maerkte/marktfinder/marktdetail/${slug}/`;
const MARKET: Market = { chain: "fristo", id: `9001/${MARKETS[0].slug}`, label: "x" };
const table = () => ({ [PAGE(MARKETS[0].slug)]: marketPage() });

describe("market ids and paths", () => {
  it("builds the id from the number and the page path and reads it back", () => {
    const id = marketIdOf("9001", PAGE("beispielhausen-musterweg-2"));
    expect(id).toBe("9001/beispielhausen-musterweg-2");
    expect(parseMarketId(id)).toEqual({ uid: "9001", slug: "beispielhausen-musterweg-2" });
    expect(detailPath("a-b")).toBe("/angebote-maerkte/marktfinder/marktdetail/a-b/");
  });
  it("refuses a path with a query, another folder, capitals or a wrong number", () => {
    expect(marketIdOf("9001", `${PAGE("x-y")}?id=5`)).toBeUndefined();
    expect(marketIdOf("9001", "/angebote-maerkte/marktfinder/marktdetail/x-y")).toBeUndefined();
    expect(marketIdOf("9001", "/other/marktdetail/x-y/")).toBeUndefined();
    expect(marketIdOf("9001", PAGE("X-Y"))).toBeUndefined();
    expect(marketIdOf("23x", PAGE("x-y"))).toBeUndefined();
    for (const bad of ["", "9001", "9001/x", "9001/../x", "9001/x/y", "a/b-c", "9001/B-C", "9001/x?id=1"])
      expect(parseMarketId(bad)).toBeNull();
  });
  it("reads the canonical address of a page", () => {
    expect(canonicalSlug(marketPage())).toBe(MARKETS[0].slug);
    expect(canonicalSlug(marketPage({ canonical: null }))).toBeUndefined();
    expect(canonicalSlug('<link rel="canonical" href="https://evil.example/x/">')).toBe("");
  });
});

describe("the market list", () => {
  const markets = parseFristoMarkets(finderPage())!;

  it("scans the script array: strings with escapes, numbers, the bare icon name, the trailing comma", () => {
    const rows = scanRows(`x marketslist=[['a\\'b','c\\u00e4',7,bare,],['z']]; y`)!;
    expect(rows).toEqual([["a'b", "cä", "7", "bare"], ["z"]]);
  });
  it("reads name, id, street, postcode, town and the coordinates of the list", () => {
    expect(markets).toHaveLength(3);
    expect(markets[0]).toEqual({
      chain: "fristo",
      id: `9001/${MARKETS[0].slug}`,
      label: "FRISTO Getränkemarkt Beispielhausen, Musterweg 2, 50667 Beispielhausen",
      name: "FRISTO Getränkemarkt Beispielhausen",
      street: "Musterweg 2",
      zip: "50667",
      town: "Beispielhausen",
      lat: 50.94,
      lon: 6.96,
    });
  });
  it("drops phone, hours and the route link", () => {
    expect(JSON.stringify(markets)).not.toMatch(/01234|Uhr|google/);
  });
  it("keeps no coordinates for hostile numbers", () => {
    for (const [lat, lng] of [
      ["NaN", "NaN"],
      ["1e308", "1e308"],
      ["", ""],
      ["50.94abc", "6.96"],
    ]) {
      const m = parseFristoMarkets(finderPage([{ ...MARKETS[0], lat, lng }]))!;
      expect([m[0].lat, m[0].lon]).toEqual([undefined, undefined]);
    }
  });
  it("keeps a market with coordinates outside Germany without them", () => {
    const far = parseFristoMarkets(finderPage([{ ...MARKETS[0], lat: "0", lng: "0" }]))!;
    expect(far[0].lat).toBeUndefined();
    expect(far[0].lon).toBeUndefined();
  });
  it("is null when the list is missing, does not close, or has no valid market", () => {
    expect(parseFristoMarkets("<html></html>")).toBeNull();
    expect(parseFristoMarkets("marketslist=[['8','48','n',1,'u','s','12345','t'")).toBeNull();
    expect(parseFristoMarkets("marketslist=[['8','48','n',1,'u','s','12345','t','p','h','/x/',i]]")).toBeNull();
  });
  it("skips a duplicate and a row with a bad number or path", () => {
    const list = parseFristoMarkets(
      finderPage([MARKETS[0], MARKETS[0], { ...MARKETS[1], uid: "x1" }, { ...MARKETS[2], slug: "A?id=3" }]),
    )!;
    expect(list.map((m) => m.id)).toEqual([`9001/${MARKETS[0].slug}`]);
  });

  it("finds markets by postcode, nearest first, and by town; nothing without a query", async () => {
    const { get, calls } = fakeGet({ [FINDER]: finderPage() }, ORIGIN);
    const byZip = await findFristoMarkets({ zip: "50667" }, get);
    expect(byZip.markets.map((m) => m.town)).toEqual(["Beispielhausen", "Probenau"]);
    expect((await findFristoMarkets({ town: "Hamburg" }, get)).markets.map((m) => m.town)).toEqual(["Hamburg-Nord"]);
    expect(await findFristoMarkets({}, get)).toEqual({ markets: [] });
    expect(calls.every((c) => c.url === `${ORIGIN}${FINDER}`)).toBe(true);
    expect(byZip.markets[0].lat).toBe(50.94);
  });
  it("throws PageChanged for a list that cannot be read and passes a failure on", async () => {
    await expect(
      findFristoMarkets({ zip: "50667" }, fakeGet({ [FINDER]: "<html/>" }, ORIGIN).get),
    ).rejects.toBeInstanceOf(PageChanged);
    await expect(findFristoMarkets({ zip: "50667" }, fakeGet({}, ORIGIN).get)).rejects.toBeInstanceOf(PageChanged);
    const blocked = new FetchFailure("blocked", "403");
    await expect(findFristoMarkets({ zip: "50667" }, fakeGet({ [FINDER]: blocked }, ORIGIN).get)).rejects.toBe(blocked);
  });
});

describe("the texts of a box", () => {
  it("reads prices strictly", () => {
    expect(euroText("5,49 €")).toBe(5.49);
    expect(euroText("1.234,50 €")).toBe(1234.5);
    expect(euroText("5.49 €")).toBeUndefined();
    for (const bad of ["5,49", "ab 5,49 €", "5,49 € 6,49 €", "5 €", "5,4 €", "-5,49 €", ""])
      expect(euroText(bad)).toBeUndefined();
  });
  it("reads days", () => {
    expect(germanDay("30.11.2026")).toBe("2026-11-30");
    expect(germanDay("31.02.2026")).toBeUndefined();
    expect(germanDay("2026-11-30")).toBeUndefined();
  });
  it("reads pack, unit price and deposit of a permanent price; the deposit is not in the unit price", () => {
    expect(boxText("6x 1,0 l | 0,92 €/l | 2,40 € Pfand")).toEqual({
      sizeText: "6x 1,0 l",
      unitPriceText: "0,92 EUR/l",
      deposit: 2.4,
    });
    expect(boxText("20x 0,5 l | 1,40 €/l | 3,10 € Pfand | Alk.: 4,9 % vol.")).toMatchObject({ deposit: 3.1 });
  });
  it("reads the validity of a highlight and the unit price without a space", () => {
    expect(boxText("0,7 l | Alk.:40 % vol. | 37,27€/l (30.11.2026 - 24.12.2026)")).toEqual({
      sizeText: "0,7 l",
      unitPriceText: "37,27 EUR/l",
      from: "2026-11-30",
      until: "2026-12-24",
    });
  });
  it("ignores a validity that is not real or runs backwards", () => {
    expect(boxText("0,7 l (31.02.2026 - 24.12.2026)").from).toBeUndefined();
    expect(boxText("0,7 l (24.12.2026 - 30.11.2026)").until).toBeUndefined();
  });
});

describe("the market page", () => {
  const page = parseMarketPage(marketPage());

  it("reads the permanent prices as regular rows with the deposit apart from the price", () => {
    expect(page.hasPermanent).toBe(true);
    expect(page.permanent).toHaveLength(6);
    expect(page.permanent[0]).toEqual({
      id: "p-musterquelle-naturell-6x-1-0-l",
      title: "Naturell",
      brand: "Musterquelle",
      price: 5.49,
      sizeText: "6x 1,0 l",
      unitPriceText: "0,92 EUR/l",
      deposit: 2.4,
      kind: "regular",
    });
  });
  it("takes names and ids as the page writes them: no kind word is added to a brand and a variant", () => {
    expect(page.permanent.map((p) => p.title)).toEqual([
      "Naturell",
      "Medium",
      "Hell",
      "Orangenlimonade",
      "Cola Mix",
      "Apfelsaft",
    ]);
    const other = parseMarketPage(
      marketPage({
        permanent: [
          { brand: "Musterquelle", name: "Naturell", line: "6x 1,0 l | Alk.: 4,9 % vol.", price: "5,49 &euro;" },
          { brand: "Musterhaus", name: "Cider", line: "6x 0,33 l | Alk.: 4,5 % vol.", price: "5,49 &euro;" },
        ],
      }),
    );
    expect(other.permanent.map((p) => p.title)).toEqual(["Naturell", "Cider"]);
    expect(other.permanent[0].id).toBe("p-musterquelle-naturell-6x-1-0-l");
  });
  it("reads the highlights as offers with their validity, and nothing else on the page", () => {
    expect(page.highlights).toEqual([
      {
        id: "h-casa-beispiel-rosso-probe-0-75-l",
        title: "Rosso Probe",
        brand: "Casa Beispiel",
        price: 7.99,
        sizeText: "0,75 l",
        unitPriceText: "10,65 EUR/l",
        from: "2026-11-30",
        until: "2026-12-24",
        kind: "offer",
      },
      expect.objectContaining({ title: "10 Jahre", brand: "MUSTERBRENNER - Single Malt", price: 26.09, kind: "offer" }),
    ]);
    expect(page.seen).toBe(8);
    expect(page.implausible).toBe(0);
    expect(JSON.stringify(page)).not.toMatch(/Verkäufer|img|fileadmin/);
  });
  it("leaves a highlight without a validity out and counts a box without a plausible price", () => {
    const p = parseMarketPage(
      marketPage({
        highlights: [{ title: "Wein-Highlight", box: { brand: "A", name: "B", line: "0,75 l", price: "7,99 &euro;" } }],
        permanent: [{ brand: "A", name: "B", line: "6x 1,0 l", price: "ab 5,49 &euro;" }],
      }),
    );
    expect(p.highlights).toEqual([]);
    expect(p.permanent).toEqual([]);
    expect(p.implausible).toBe(1);
  });
  it("gives unique ids for the same product twice", () => {
    const b = PERMANENT_BOX();
    const p = parseMarketPage(marketPage({ permanent: [b, b, b] }));
    expect(new Set(p.permanent.map((x) => x.id)).size).toBe(3);
  });
  it("does not read a section that is not one of the two", () => {
    const p = parseMarketPage(marketPage({ heading: "Neu im Markt" }));
    expect(p.hasPermanent).toBe(false);
    expect(p.permanent).toEqual([]);
  });
});

function PERMANENT_BOX() {
  return { brand: "A", name: "B", line: "6x 1,0 l | 0,92 €/l", price: "5,49 &euro;" };
}

describe("the offers and the regular prices of a market", () => {
  it("tells the bar that its one request has none after it (#393)", async () => {
    const { get, calls } = fakeGet(table(), ORIGIN);
    await fristo.fetchOffers(MARKET, get, TODAY);
    expect(calls.map((c) => c.options?.ahead)).toEqual([0]);
  });

  it("reads the market page by its plain path and gives the highlights with the week of today", async () => {
    const { get, calls } = fakeGet(table(), ORIGIN);
    const out = await fristo.fetchOffers(MARKET, get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.products).toHaveLength(2);
    expect(out.products.every((p) => p.kind === "offer" && p.from === "2026-11-30")).toBe(true);
    expect(out.week).toEqual({ from: "2026-11-30", until: "2026-12-06" });
    expect(calls.map((c) => c.url)).toEqual([`${ORIGIN}${PAGE(MARKETS[0].slug)}`]);
    expect(calls[0].url).not.toMatch(/[?]|cHash|tx_maerkte/);
  });
  it("gives the permanent prices as regular rows and the wanted items that none meets as misses", async () => {
    const { get } = fakeGet(table(), ORIGIN);
    const out = await fristo.fetchRegular!(
      MARKET,
      [
        { key: "orangenlimonade", name: "Orangenlimonade", unit: "ml" },
        { key: "kaviar", name: "Kaviar", unit: "g" },
      ],
      get,
      TODAY,
    );
    expect(out.status).toBe("ok");
    expect(out.products).toHaveLength(6);
    expect(out.products.every((p) => p.kind === "regular")).toBe(true);
    expect(out.misses).toEqual(["kaviar"]);
  });
  const KIND_PAGE = marketPage({
    permanent: [
      { brand: "SilberQuelle", name: "Naturell", line: "6x 1,0 l | 0,92 €/l | 2,40 € Pfand", price: "5,49 &euro;" },
      {
        brand: "Krombacher",
        name: "Pils",
        line: "20x 0,5 l | 1,40 €/l | 3,10 € Pfand | Alk.: 4,8 % vol.",
        price: "13,99 &euro;",
      },
      {
        brand: "Krombacher",
        name: "Radler",
        line: "20x 0,5 l | 1,20 €/l | 3,10 € Pfand | Alk.: 2,5 % vol.",
        price: "12,99 &euro;",
      },
      { brand: "Musterquelle", name: "Naturell", line: "6x 1,0 l | 0,92 €/l | 2,40 € Pfand", price: "4,99 &euro;" },
    ],
  });
  const missesOf = async (html: string, names: string[]) => {
    const { get } = fakeGet({ [PAGE(MARKETS[0].slug)]: html }, ORIGIN);
    const wanted = names.map((name) => ({ key: name.toLowerCase(), name, unit: "ml" }));
    return (await fristo.fetchRegular!(MARKET, wanted, get, TODAY)).misses;
  };
  it("a generic item (Mineralwasser, Bier) meets a brand of the table, the row itself is not changed", async () => {
    const { get } = fakeGet({ [PAGE(MARKETS[0].slug)]: KIND_PAGE }, ORIGIN);
    const out = await fristo.fetchRegular!(
      MARKET,
      [{ key: "mineralwasser", name: "Mineralwasser", unit: "ml" }],
      get,
      TODAY,
    );
    expect(out.misses).toEqual([]);
    expect(out.products.map((p) => [p.brand, p.title])).toContainEqual(["SilberQuelle", "Naturell"]);
    expect(await missesOf(KIND_PAGE, ["Bier", "Mineralwasser"])).toEqual([]);
  });
  it("a kind that no brand of the table has, a cancelled variety and a brand outside the table stay misses", async () => {
    expect(await missesOf(KIND_PAGE, ["Limonade", "Cola", "Saft"])).toEqual(["limonade", "cola", "saft"]);
    const onlyOthers = marketPage({
      permanent: [
        { brand: "Krombacher", name: "Radler", line: "20x 0,5 l | 1,20 €/l | 3,10 € Pfand", price: "12,99 &euro;" },
        { brand: "Musterquelle", name: "Naturell", line: "6x 1,0 l | 0,92 €/l | 2,40 € Pfand", price: "4,99 &euro;" },
      ],
    });
    expect(await missesOf(onlyOthers, ["Bier", "Mineralwasser"])).toEqual(["bier", "mineralwasser"]);
  });
  it("a generic item (Mineralwasser) is a miss while the page names only brand and variety (no kind word on the page)", async () => {
    const { get } = fakeGet(table(), ORIGIN);
    const out = await fristo.fetchRegular!(
      MARKET,
      [{ key: "mineralwasser", name: "Mineralwasser", unit: "ml" }],
      get,
      TODAY,
    );
    expect(out.misses).toEqual(["mineralwasser"]);
  });
  it("reads the page once when offers and regular prices are due in one run, and again for the next run", async () => {
    const f = createFristo();
    const { get, calls } = fakeGet(table(), ORIGIN);
    await f.fetchOffers(MARKET, get, TODAY);
    await f.fetchRegular!(MARKET, [], get, TODAY);
    expect(calls).toHaveLength(1);
    await f.fetchRegular!(MARKET, [], get, TODAY);
    expect(calls).toHaveLength(2);
    await f.fetchOffers(MARKET, get, TODAY);
    expect(calls).toHaveLength(3);
  });
  it("does not use a page of another day or market", async () => {
    const f = createFristo();
    const { get, calls } = fakeGet(table(), ORIGIN);
    await f.fetchOffers(MARKET, get, TODAY);
    await f.fetchRegular!(MARKET, [], get, "2026-12-03");
    expect(calls).toHaveLength(2);
  });
  it("is a quiet week, not a changed page, when there are no highlights", async () => {
    const { get } = fakeGet({ [PAGE(MARKETS[0].slug)]: marketPage({ highlights: [] }) }, ORIGIN);
    const out = await fristo.fetchOffers(MARKET, get, TODAY);
    expect(out).toMatchObject({ status: "ok", products: [] });
    expect(out.week).toEqual({ from: "2026-11-30", until: "2026-12-06" });
    expect(out.counted).toBe(6);
  });
  it("leaves the highlights out with a note when boxes are there but none has a readable validity (a changed date format)", async () => {
    const run = async (line: string) => {
      const hl = HIGHLIGHTS.map((h) => ({ ...h, box: { ...h.box, line } }));
      const { get } = fakeGet({ [PAGE(MARKETS[0].slug)]: marketPage({ highlights: hl }) }, ORIGIN);
      return fristo.fetchOffers(MARKET, get, TODAY);
    };
    for (const line of [
      "0,75 l | 10,65€/l (30.11. - 24.12.2026)",
      "0,75 l | 10,65€/l 30.11.2026 – 24.12.2026",
      "0,75 l | 10,65€/l gültig bis 24.12.2026",
    ]) {
      const out = await run(line);
      expect(out).toMatchObject({ status: "partial", products: [], counted: 6 });
      expect(out.note).toMatch(/highlights/);
    }
    expect((await run("0,75 l | 10,65€/l (30.11.2026 - 24.12.2026)")).status).toBe("ok");
  });
  it("uses the days of today's week for highlights that started long ago", async () => {
    const old = HIGHLIGHTS.map((h) => ({
      ...h,
      box: { ...h.box, line: "0,75 l | 10,65€/l (01.10.2026 - 24.12.2026)" },
    }));
    const { get } = fakeGet({ [PAGE(MARKETS[0].slug)]: marketPage({ highlights: old }) }, ORIGIN);
    expect((await fristo.fetchOffers(MARKET, get, TODAY)).week).toEqual({ from: "2026-11-30", until: "2026-12-06" });
  });

  it("ends changed for a page without the permanent section, for another market and for too many bad prices", async () => {
    const run = async (html: string) =>
      (await fristo.fetchOffers(MARKET, fakeGet({ [PAGE(MARKETS[0].slug)]: html }, ORIGIN).get, TODAY)).status;
    expect(await run(marketPage({ heading: "Sonstiges" }))).toBe("changed");
    expect(await run("<html><main></main></html>")).toBe("changed");
    expect(await run(marketPage({ canonical: "anderer-markt-1" }))).toBe("changed");
    const bad = marketPage({ permanent: [PERMANENT_BOX(), { ...PERMANENT_BOX(), price: "kostenlos" }] });
    expect(await run(bad)).toBe("changed");
    expect(await run(marketPage({ canonical: null }))).toBe("ok");
  });
  it("takes a canonical address in another shape (http, no www, no slash, a query) as a changed page, not a vanished market", async () => {
    for (const href of [
      `http://www.fristo.de/angebote-maerkte/marktfinder/`,
      `https://fristo.de/angebote-maerkte/marktfinder/`,
      `https://www.fristo.de/angebote-maerkte/marktfinder`,
      `https://www.fristo.de/angebote-maerkte/marktfinder/?x=1`,
    ]) {
      const html = marketPage().replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${href}" />`);
      const out = await fristo.fetchOffers(MARKET, fakeGet({ [PAGE(MARKETS[0].slug)]: html }, ORIGIN).get, TODAY);
      expect(out.status).toBe("changed");
    }
  });
  it("treats the market finder's canonical address (a closed market sent on) like a page that is gone", async () => {
    const html = marketPage().replace(
      /<link rel="canonical"[^>]*>/,
      '<link rel="canonical" href="https://www.fristo.de/angebote-maerkte/marktfinder/" />',
    );
    const out = await fristo.fetchOffers(MARKET, fakeGet({ [PAGE(MARKETS[0].slug)]: html }, ORIGIN).get, TODAY);
    expect(out.status).toBe("error");
    expect(out.note).toMatch(/search for the market again/);
  });
  it("is an error with a hint for a gone page and for an id that is not ours; no request for the latter", async () => {
    const gone = await fristo.fetchOffers(MARKET, fakeGet({}, ORIGIN).get, TODAY);
    expect(gone.status).toBe("error");
    expect(gone.note).toMatch(/search for the market again/);
    const { get, calls } = fakeGet(table(), ORIGIN);
    for (const id of ["", "9001", "9001/../x", "5/x?id=1"]) {
      const out = await fristo.fetchOffers({ ...MARKET, id }, get, TODAY);
      expect(out.status).toBe("error");
    }
    expect((await fristo.fetchOffers(null, get, TODAY)).status).toBe("error");
    expect(calls).toHaveLength(0);
  });
  it("turns a refusal and a lost connection into their outcomes", async () => {
    const run = async (kind: "blocked" | "offline") =>
      (
        await fristo.fetchOffers(
          MARKET,
          fakeGet({ [PAGE(MARKETS[0].slug)]: new FetchFailure(kind, "x") }, ORIGIN).get,
          TODAY,
        )
      ).status;
    expect(await run("blocked")).toBe("blocked");
    expect(await run("offline")).toBe("offline");
  });
  it("reads a page directly", async () => {
    const out = await readMarketPage(MARKET, fakeGet(table(), ORIGIN).get);
    expect("page" in out && out.page.permanent.length).toBe(6);
  });
  it("is declared with its host, market need and parser", () => {
    expect(fristo).toMatchObject({ id: "fristo", name: "Fristo", hosts: ["www.fristo.de"], needsMarket: true });
    expect(fristo.parser).toBe("fristo@1");
  });
});
