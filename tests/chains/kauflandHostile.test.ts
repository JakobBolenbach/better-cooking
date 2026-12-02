import { describe, expect, it } from "vitest";
import { parseOffers } from "../../src/chains/kaufland";
import { basePriceText, moneyText, sizeFrom, ssrProps, storeHas, storeOfferList } from "../../src/chains/kauflandData";
import { offersPage, storeList, type FixtureOffer } from "./kauflandFixtures";

const aisle = (offers: FixtureOffer[], name = "03_Molkereiprodukte__Fette") => offersPage([{ name, offers }]);
describe("hostile pages", () => {
  const hostile: FixtureOffer[] = [
    {
      klNr: "00900001",
      title: "<script>alert(1)</script>Böse",
      subtitle: "[[Link]] | Pipe\n# Kopf\n- Zeile",
      price: 1,
      unit: "je <b>500</b>-g-Packg.\n![x](y)",
    },
    { klNr: "00900002", title: "A&#x2028;B &lt;img src=x onerror=1&gt; &#0; &amp; C", price: 1.5 },
    { klNr: "00900003", title: "x".repeat(5000), subtitle: "y".repeat(5000), price: 1, unit: "z".repeat(5000) },
  ];
  const products = parseOffers(aisle(hostile))!.products;

  it("returns plain one-line text without markup, line breaks or control characters", () => {
    for (const p of products)
      for (const text of [p.title, p.brand, p.sizeText, p.category]) {
        if (text === undefined) continue;
        expect(
          [...text].filter((ch) => "<>".includes(ch) || ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 0x2028),
        ).toEqual([]);
      }
    expect(products[0].title).toBe("[[Link]] | Pipe # Kopf - Zeile");
    expect(products[0].brand).toBe("alert(1) Böse");
    expect(products[0].sizeText).toBe("je 500 -g-Packg. ![x](y)");
    expect(products[1].title).toBe("A B & C");
  });

  it("caps long text", () => {
    expect(products[2].title.length).toBeLessThanOrEqual(120);
    expect(products[2].brand!.length).toBeLessThanOrEqual(60);
    expect(products[2].sizeText!.length).toBeLessThanOrEqual(60);
  });

  it("is not fooled by a script tag inside a string of the state", () => {
    const html = aisle([{ klNr: "00910001", title: "</script><script>alert(1)</script>Rest", price: 1 }]);
    expect(parseOffers(html)!.products[0].title).toBe("alert(1) Rest");
  });

  it("reads the state only from an assignment of the OfferTemplate and survives other scripts", () => {
    const fake = `window.SSR['x'] = {"component":"Other","props":{}}; var s = "window.SSR['y'] = {"; `;
    const html = offersPage(
      [{ name: "03_Molkereiprodukte__Fette", offers: [{ klNr: "00920001", title: "Echt", price: 1 }] }],
      { before: fake },
    );
    expect(parseOffers(html)!.products.map((p) => p.title)).toEqual(["Echt"]);
  });

  it("does not hang on a page of repeated script starts or an unterminated state", () => {
    const t0 = Date.now();
    expect(parseOffers("<script>window.SSR['a'] = {".repeat(20000))).toBeNull();
    expect(parseOffers("<script ".repeat(50000))).toBeNull();
    expect(
      parseOffers(`<script>window.SSR['a'] = {"component":"OfferTemplate","props":{"offerData":{"cycles":[`),
    ).toBeNull();
    expect(Date.now() - t0).toBeLessThan(3000);
  });

  it("does not scan quadratically over a closed script block of unclosed assignments", () => {
    const t0 = Date.now();
    for (const piece of ["window.SSR['a'] = {", `window.SSR['a'] = {"k":"`, `window.SSR['a'] = {"k":"\\`]) {
      expect(parseOffers(`<script>${piece.repeat(200000)}</script>`)).toBeNull();
    }
    expect(Date.now() - t0).toBeLessThan(3000);
  });

  it("ignores a state that is not valid JSON, and cycles or categories of the wrong type", () => {
    expect(parseOffers(`<script>window.SSR['a'] = {"component":"OfferTemplate", oops}</script>`)).toBeNull();
    const bad = (offerData: unknown) =>
      `<script>window.SSR['a'] = ${JSON.stringify({ component: "OfferTemplate", props: { offerData } })}</script>`;
    expect(parseOffers(bad({ cycles: "x" }))).toBeNull();
    expect(
      parseOffers(
        bad({
          cycles: [{ categories: "x" }, null, { categories: [null, { offers: "x" }, { offers: [null, 5, "a"] }] }],
        }),
      )!.products,
    ).toEqual([]);
  });
});

describe("text helpers", () => {
  it("reads money texts, never UVP or free text", () => {
    expect(moneyText("2.49")).toBe(2.49);
    expect(moneyText("0.29*")).toBe(0.29);
    expect(moneyText("UVP 25.00")).toBeUndefined();
    expect(moneyText("2,49")).toBeUndefined();
    expect(moneyText("99999")).toBeUndefined();
    expect(moneyText(2.49)).toBeUndefined();
  });

  it("reads per-kilo and per-litre unit prices only", () => {
    expect(basePriceText("(1 kg = 1.66)")).toBe("1,66 EUR/kg");
    expect(basePriceText("(1 l = 15.70)")).toBe("15,70 EUR/l");
    expect(basePriceText("Abtropfgewicht 200 g (1 kg = 3.73)")).toBe("3,73 EUR/kg");
    expect(basePriceText("(1 kg = 1.66 - 2.00)")).toBeUndefined();
    expect(basePriceText("(pro Anwendung = 0.12)")).toBeUndefined();
    expect(basePriceText(null)).toBeUndefined();
  });

  it("reads the pack", () => {
    expect(sizeFrom("je 100 g", 60)).toBe("je 100 g");
    expect(sizeFrom("je", 60)).toBe("");
    expect(sizeFrom(5, 60)).toBe("");
  });

  it("reads the store's list and nothing else", () => {
    expect([...storeOfferList(storeList(["00100001", "00100002"]))!.keys()]).toEqual(["00100001", "00100002"]);
    expect(storeOfferList(JSON.stringify([{ klNr: "../x" }, { klNr: 5 }, null, "a"]))!.size).toBe(0);
    expect(storeOfferList("{}")).toBeUndefined();
    expect(storeOfferList("not json")).toBeUndefined();
    // An entry without real days only says that the store has the article.
    const loose = storeOfferList(JSON.stringify([{ klNr: "00100001", dateFrom: "x", dateTo: 5 }]))!;
    expect(storeHas(loose, "00100001", "2027-02-01", "2027-02-06")).toBe(true);
    expect(storeHas(loose, "00100002", "2027-02-01", "2027-02-06")).toBe(false);
  });

  it("finds a state with braces and quotes inside strings", () => {
    const html = `<script>window.SSR['a'] = {"component":"X","props":{"t":"} \\" {"}}</script>`;
    expect(ssrProps(html, "X")).toEqual({ t: '} " {' });
  });
});
