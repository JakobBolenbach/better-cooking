import { describe, expect, it } from "vitest";
import { edeka } from "../../src/chains/edeka";
import { germanDay } from "../../src/chains/common";
import { baseUnitPrice, packText } from "../../src/chains/edekaData";
import { fetchEdekaOffers, parseOffersPage, validity } from "../../src/chains/edekaOffers";
import { FetchFailure, type Market } from "../../src/chains/types";
import { packAmount } from "../../src/packText";
import { OFFERS, offersPage, type FxOffer } from "./edekaFixtures";
import { fakeGet } from "./fakeGet";

const ORIGIN = "https://www.edeka.de";
const MARKET: Market = { chain: "edeka", id: "700101", label: "EDEKA Beispiel, Musterweg 1, 50667 Beispielstadt" };
const PATH = "/maerkte/700101/angebote/";
const TODAY = "2026-12-02";

const run = (html: string | FetchFailure | undefined, today = TODAY, market: Market | null = MARKET) => {
  const { get, calls } = fakeGet(html === undefined ? {} : { [PATH]: html }, ORIGIN);
  return fetchEdekaOffers(market, get, today).then((out) => ({ out, calls }));
};

describe("EDEKA offer page", () => {
  const read = parseOffersPage(offersPage())!;
  const by = (title: string) => read.products.find((p) => p.title === title)!;

  it("reads the week, the market and a row per food offer", () => {
    expect(read.week).toEqual({ from: "2026-11-30", until: "2026-12-05" });
    expect(read.market).toBe("700101");
    expect(read.seen).toBe(OFFERS.length);
    expect(read.products.map((p) => p.title)).toEqual([
      "Beispiel Gurke",
      "Probe Milchdrink",
      "Muster Schokolade",
      "Nur App Joghurt",
    ]);
    for (const p of read.products) expect(p).toMatchObject({ kind: "offer", from: "2026-11-30", until: "2026-12-05" });
    expect(new Set(read.products.map((p) => p.id)).size).toBe(read.products.length);
  });
  it("takes the fixed price from the label, also when the page's JSON has none", () => {
    expect(by("Beispiel Gurke")).toMatchObject({ price: 0.85 });
    expect(by("Muster Schokolade")).toMatchObject({ price: 1.39 });
  });
  it("flags the app price beside the price without the app, and an app-only offer has no price", () => {
    expect(by("Probe Milchdrink")).toMatchObject({ price: 1.15, appPrice: 0.95 });
    const only = by("Nur App Joghurt");
    expect(only.appPrice).toBe(0.45);
    expect(only.price).toBeUndefined();
  });
  it("never invents a regular price: the 30 day low and the percentage are no statt price", () => {
    for (const p of read.products) expect(p.earlier).toBeUndefined();
  });
  it("keeps the pack line and the base price that goes with the price", () => {
    expect(by("Muster Schokolade")).toMatchObject({ sizeText: "diverse Sorten, 90g", unitPriceText: "15,40 EUR/kg" });
    // With an app price the price without the app takes "ohne App"; an app-only offer takes "mit App".
    expect(by("Probe Milchdrink").unitPriceText).toBe("3,39 EUR/l");
    expect(by("Nur App Joghurt").unitPriceText).toBe("2,60 EUR/kg");
    expect(by("Beispiel Gurke").unitPriceText).toBeUndefined();
  });
  it("gives packs the existing helper can read", () => {
    const s = by("Muster Schokolade");
    expect(packAmount(s.sizeText, { price: s.price, unitPrice: s.unitPriceText, item: s.title }).amount).toBe("90 g");
    const m = by("Probe Milchdrink");
    expect(packAmount(m.sizeText, { price: m.price, unitPrice: m.unitPriceText, item: m.title }).amount).toBe("330 ml");
  });
  it("drops non-food by the page's category", () => {
    const titles = read.products.map((p) => p.title);
    for (const gone of ["Test Spülmittel", "Test Hundefutter", "Erfundenes Spielzeug"])
      expect(titles).not.toContain(gone);
  });
  it("counts an offer without a price label as implausible, not as a row", () => {
    const r = parseOffersPage(offersPage({ offers: [{ title: "Ohne Preis", jsonPrice: 1.5 }, OFFERS[0]] }))!;
    expect(r.products.map((p) => p.title)).toEqual(["Beispiel Gurke"]);
    expect(r.implausible).toBe(1);
  });
  it("takes an offer once and ignores a price of zero or an absurd one", () => {
    const dup: FxOffer = { ...OFFERS[0], id: "00000000-0000-4000-8000-0000000000aa" };
    const zero: FxOffer = { title: "Null", fixed: { price: "0.00" } };
    const huge: FxOffer = { title: "Riesig", fixed: { price: "9999.99" } };
    const r = parseOffersPage(offersPage({ offers: [dup, dup, zero, huge] }))!;
    expect(r.products).toHaveLength(1);
    expect(r.implausible).toBe(2);
  });
  it("keeps the end of a long pack line, where the pack stands, cut at a word", () => {
    const long = "Hartkäse, würzig-pikantes Aroma, mild und lange gereift, 49 % Fett i. Tr., 100 g";
    const cut = packText(long, 30);
    expect(cut.length).toBeLessThanOrEqual(30);
    expect(cut.endsWith("100 g")).toBe(true);
    expect(long.endsWith(cut) && long.charAt(long.length - cut.length - 1) === " ").toBe(true);
    expect(packText("kurz, 1 kg", 40)).toBe("kurz, 1 kg");
  });
  it("is not understood without the validity line, without a single offer, or for an unrelated page", () => {
    expect(parseOffersPage(offersPage({ validity: false }))).toBeNull();
    expect(parseOffersPage(offersPage({ offers: [] }))).toBeNull();
    expect(parseOffersPage("<html><body>Seite nicht gefunden</body></html>")).toBeNull();
    expect(parseOffersPage("")).toBeNull();
  });
  it("reads the validity line only when the days are real and at most two weeks apart", () => {
    expect(validity("Gültig vom <strong>30.11.2026</strong> bis zum <strong>05.12.2026</strong>")).toEqual({
      from: "2026-11-30",
      until: "2026-12-05",
    });
    expect(validity("Gültig vom 31.02.2026 bis zum 05.03.2026")).toBeUndefined();
    expect(validity("Gültig vom 05.12.2026 bis zum 30.11.2026")).toBeUndefined();
    expect(validity("Gültig vom 01.01.2026 bis zum 31.12.2026")).toBeUndefined();
    expect(germanDay("5.1.2026")).toBe("2026-01-05");
    expect(germanDay("2026-01-05")).toBeUndefined();
  });
  it("reads base prices only when they are one clear price", () => {
    expect(baseUnitPrice("Grundpreis: 1kg = € 15,40")).toBe("15,40 EUR/kg");
    expect(baseUnitPrice("1 L = 2,50")).toBe("2,50 EUR/l");
    expect(baseUnitPrice("100 g = 1,29")).toBe("1,29 EUR/100 g");
    expect(baseUnitPrice("1 kg = 2,50 - 3,00")).toBeUndefined();
    expect(baseUnitPrice("1 kg = 3,00 / 1 L = 2,00")).toBeUndefined();
    expect(baseUnitPrice("1 WL = 0,15")).toBeUndefined();
    expect(baseUnitPrice("")).toBeUndefined();
  });
  it("makes hostile text harmless: tags, entities, line breaks, markup of a note", () => {
    const evil: FxOffer = {
      title: "<img src=x onerror=1>Evil | [[Link]] &lt;b&gt;x&lt;/b&gt;\n# Kopf",
      fixed: { price: "1.50" },
      pack: "<script>alert(1)</script> 500 g\n- Punkt",
    };
    const r = parseOffersPage(offersPage({ offers: [evil] }))!;
    expect(r.products).toHaveLength(1);
    const p = r.products[0];
    for (const t of [p.title, p.sizeText ?? ""]) expect(t).not.toMatch(/[<>\n\r]/);
    expect(p.title.length).toBeLessThanOrEqual(120);
  });
  it("reads the real structure fast: a page of several hundred offers", () => {
    const many = Array.from({ length: 600 }, (_, i): FxOffer => ({
      title: `Artikel ${i}`,
      fixed: { price: "1.99" },
      pack: "500 g",
    }));
    const t = Date.now();
    expect(parseOffersPage(offersPage({ offers: many }))!.products).toHaveLength(600);
    expect(Date.now() - t).toBeLessThan(2000);
  });
});

describe("EDEKA offers run", () => {
  it("asks the one offer page of the market and gives the offers of the week", async () => {
    const { out, calls } = await run(offersPage());
    expect(calls.map((c) => c.url)).toEqual([`${ORIGIN}${PATH}`]);
    expect(out).toMatchObject({
      status: "ok",
      week: { from: "2026-11-30", until: "2026-12-05" },
      urls: [`${ORIGIN}${PATH}`],
    });
    expect(out.products).toHaveLength(4);
    expect(out.note).toBeUndefined();
    expect(out.products.some((p) => p.preview)).toBe(false);
  });
  it("is the chain's offers part, and the chain has no regular prices", async () => {
    const { get } = fakeGet({ [PATH]: offersPage() }, ORIGIN);
    expect((await edeka.fetchOffers(MARKET, get, TODAY)).status).toBe("ok");
    expect("fetchRegular" in edeka).toBe(false);
  });
  it("sends no request for a market id of another shape", async () => {
    for (const id of ["../../etc", "70 0101", "", "abc", "12345678901"]) {
      const { out, calls } = await run(offersPage(), TODAY, { ...MARKET, id });
      expect(out.status).toBe("error");
      expect(calls).toHaveLength(0);
    }
    expect((await run(offersPage(), TODAY, null)).out.status).toBe("error");
  });
  it("ends changed, writes nothing and throws nothing when the page is not understood", async () => {
    for (const html of ["<html>neu</html>", offersPage({ validity: false }), offersPage({ offers: [] }), ""]) {
      const { out } = await run(html);
      expect(out).toMatchObject({ status: "changed", products: [] });
      expect(out.note).toContain("not understood");
    }
  });
  it("ends changed for another market's page, for no food, and for too many offers without a price", async () => {
    expect((await run(offersPage({ market: "700999" }))).out).toMatchObject({
      status: "changed",
      note: "EDEKA: the page is for another market.",
    });
    expect((await run(offersPage({ offers: [OFFERS[4], OFFERS[6]] }))).out.status).toBe("changed");
    const nothing = Array.from({ length: 5 }, (_, i): FxOffer => ({ title: `Ohne ${i}` }));
    expect((await run(offersPage({ offers: [OFFERS[0], ...nothing] }))).out.status).toBe("changed");
  });
  it("accepts a page that does not name its market", async () => {
    expect((await run(offersPage({ marketLink: false }))).out.status).toBe("ok");
  });
  it("is blocked at a refusal and a challenge failure, never retries, and keeps no rows", async () => {
    const { get, calls } = fakeGet({ [PATH]: new FetchFailure("blocked", "403") }, ORIGIN);
    const out = await fetchEdekaOffers(MARKET, get, TODAY);
    expect(out).toMatchObject({ status: "blocked", products: [] });
    expect(calls).toHaveLength(1);
  });
  it("maps no connection and a timeout to offline, not to a bug", async () => {
    expect((await run(new FetchFailure("offline", "x"))).out.status).toBe("offline");
    expect((await run(new FetchFailure("timeout", "x"))).out.status).toBe("offline");
  });
  it("says the market is gone when its page is not there (404), as a result to search again", async () => {
    const { out } = await run(undefined);
    expect(out).toMatchObject({ status: "error", products: [] });
    expect(out.note).toContain("search for the market again");
  });
  it("marks next week's page as a preview and says last week's page is old", async () => {
    const next = await run(offersPage({ validity: ["07.12.2026", "12.12.2026"] }), "2026-12-06");
    expect(next.out.status).toBe("ok");
    expect(next.out.products.every((p) => p.preview)).toBe(true);
    expect(next.out.note).toContain("next week");
    const last = await run(offersPage(), "2026-12-06");
    expect(last.out).toMatchObject({ status: "ok", week: { until: "2026-12-05" } });
    expect(last.out.note).toContain("last week");
    expect((await run(offersPage(), "2026-12-20")).out.status).toBe("changed");
  });
});
