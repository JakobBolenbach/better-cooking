import { describe, expect, it } from "vitest";
import { fetchReweRegular, parseProducts } from "../../src/chains/reweSearch";
import { FetchFailure, type Market, type WantedItem } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { BUTTER, MILCH, ZWIEBELN, searchAnswer, type FxProduct } from "./reweFixtures";

const TODAY = "2026-12-08";
const ORIGIN = "https://www.rewe.de";
const MARKET: Market = { chain: "rewe", id: "4300101", label: "REWE Markt, Musterweg 1, 50667 Beispielstadt" };
const want = (key: string, name: string, unit?: string): WantedItem => ({ key, name, ...(unit ? { unit } : {}) });
const path = (term: string, id = "4300101") =>
  `/api/stationary-product-search/products?query=${encodeURIComponent(term)}&wwIdent=${id}`;

describe("parseProducts", () => {
  const read = parseProducts(searchAnswer(BUTTER), TODAY)!;

  it("reads article number, title, price in euro, pack and unit price", () => {
    expect(read).toHaveLength(3);
    expect(read[0].product).toEqual({
      id: "1000001",
      title: "Beispiel Butter 250g",
      price: 1.79,
      sizeText: "250g",
      unitPriceText: "7,16 EUR/kg",
      kind: "regular",
    });
    expect(read[0].offer).toBeUndefined();
  });
  it("stores the regular price as the row and a lower current price as a day offer valid today only", () => {
    expect(read[1].product).toMatchObject({ id: "1000002", price: 2.99, kind: "regular" });
    expect(read[1].offer).toMatchObject({
      id: "1000002",
      price: 1.11,
      earlier: 2.99,
      from: TODAY,
      until: TODAY,
      kind: "offer",
    });
  });
  it("keeps the pack of a piece and drops the unit price that has no scale", () => {
    const milk = parseProducts(searchAnswer(MILCH), TODAY)!;
    expect(milk[0].product.sizeText).toBe("1l");
    expect(milk[0].product.unitPriceText).toBeUndefined();
    const onion = parseProducts(searchAnswer(ZWIEBELN), TODAY)!;
    expect(onion[1].product.sizeText).toBe("1 Stück ca. 120 g");
    expect(onion[1].product.unitPriceText).toBe("1,29 EUR/kg");
  });
  it("reads the deposit in euro, and none for 0", () => {
    const milk = parseProducts(searchAnswer(MILCH), TODAY)!;
    expect(milk[1].product.deposit).toBe(0.15);
    expect(milk[0].product.deposit).toBeUndefined();
  });
  it("reads no image address, brand, commodity group or shop flag", () => {
    for (const hit of read)
      expect(Object.keys(hit.product).sort()).toEqual(
        expect.not.arrayContaining(["image", "brand", "category", "page"]),
      );
    expect(JSON.stringify(read)).not.toMatch(/img\.example|beispielmarke|2011/);
  });
  it("drops a product without an article number, a title or a plausible price", () => {
    const good = Array.from({ length: 30 }, (_, i) => ({ id: String(100 + i), title: `Gut ${i}`, current: 100 }));
    const body = searchAnswer([
      ...good,
      { id: "1", title: "Gut", current: 100 },
      { id: "../x", title: "Falsche Nummer", current: 100 },
      { id: "2", title: "", current: 100 },
      { id: "3", title: "Preis null", current: 0 },
      { id: "4", title: "Preis riesig", current: 9999999 },
      { id: "5", title: "Preis Text", current: "1,00" },
    ]);
    expect(parseProducts(body, TODAY)!.map((h) => h.product.id)).toEqual([...good.map((g) => g.id), "1"]);
  });
  it("takes a price in euro for no price, not for 0,02 EUR (a changed unit would otherwise be written as a price 100 times too low)", () => {
    const euro = searchAnswer([
      { id: "1", title: "Butter", current: 1.79, regular: 1.79 },
      { id: "2", title: "Milch", current: 0.99, regular: 0.99 },
    ]);
    expect(parseProducts(euro, TODAY)).toBeNull();
  });
  it("is unreadable when more than a tenth of the products have no plausible price, and drops a single odd one", () => {
    const row = (i: number, current: unknown) => ({ id: String(100 + i), title: `P${i}`, current });
    const ok = Array.from({ length: 12 }, (_, i) => row(i, 100));
    expect(parseProducts(searchAnswer([...ok, row(20, 1.5)]), TODAY)).toHaveLength(12);
    expect(parseProducts(searchAnswer([...ok, row(20, 1.5), row(21, 2.5)]), TODAY)).toBeNull();
  });
  it("does not fall back to the current price when a regular price is there but unreadable: the product counts as odd", () => {
    const row = (i: number, regular: unknown) => ({ id: String(100 + i), title: `P${i}`, current: 100, regular });
    const ok = Array.from({ length: 12 }, (_, i) => row(i, 150));
    // one odd product is dropped (it is no offer of the day either), two of fourteen are over the share
    const one = parseProducts(searchAnswer([...ok, row(20, 1.5)]), TODAY)!;
    expect(one).toHaveLength(12);
    expect(one.map((h) => h.product.id)).not.toContain("120");
    expect(parseProducts(searchAnswer([...ok, row(20, 1.5), row(21, "1,50")]), TODAY)).toBeNull();
  });
  it("takes the shelf price when current is above regular, and no offer", () => {
    const [h] = parseProducts(searchAnswer([{ id: "7", title: "Teurer", current: 250, regular: 199 }]), TODAY)!;
    expect(h.product).toMatchObject({ price: 2.5, kind: "regular" });
    expect(h.offer).toBeUndefined();
  });
  it("is null for another shape, and an empty list is an empty answer", () => {
    expect(parseProducts("{}", TODAY)).toBeNull();
    expect(parseProducts('{"items": []}', TODAY)).toBeNull();
    expect(parseProducts("<html>", TODAY)).toBeNull();
    expect(parseProducts('{"products": []}', TODAY)).toEqual([]);
    // A renamed price field would look like "nothing found": a list without one readable product is unreadable.
    expect(parseProducts('{"products": [{"id": "1", "title": "x", "pricing": {"now": 100}}]}', TODAY)).toBeNull();
  });
  it("makes a hostile title one plain line", () => {
    const body = searchAnswer([{ id: "9", title: "Butter <script>x</script>\n# [[Titel]] | a‮", current: 100 }]);
    const title = parseProducts(body, TODAY)![0].product.title;
    expect(title).not.toMatch(/[\n<‮]/);
  });
});

describe("fetchReweRegular", () => {
  it("asks once per item, for its first buy name and the market, and reads the matching products", async () => {
    const { get, calls } = fakeGet(
      { [path("Butter")]: searchAnswer(BUTTER), [path("Zwiebeln")]: searchAnswer(ZWIEBELN) },
      ORIGIN,
    );
    const out = await fetchReweRegular(MARKET, [want("a", "Butter", "g"), want("b", "Zwiebeln")], get, TODAY);
    expect(calls.map((c) => c.url)).toEqual([`${ORIGIN}${path("Butter")}`, `${ORIGIN}${path("Zwiebeln")}`]);
    expect(out.status).toBe("ok");
    expect(out.misses).toEqual([]);
    expect(out.products.map((p) => p.title)).toContain("Beispiel Butter 250g");
    expect(out.products.every((p) => p.kind === "regular" && p.page === undefined)).toBe(true);
    expect(out.dayOffers?.map((o) => o.id)).toEqual(["1000002"]);
    expect(out.urls).toHaveLength(2);
  });
  it("keeps the full-fat product of a light name, the plan prices the line with it as an estimate (issue #363)", async () => {
    const FETA: FxProduct[] = [
      { id: "1000101", title: "Beispiel Feta Käse 200g", current: 199 },
      { id: "1000102", title: "Probe Joghurt 500g", current: 89 },
    ];
    const { get } = fakeGet({ [path("Light Feta")]: searchAnswer(FETA) }, ORIGIN);
    const out = await fetchReweRegular(MARKET, [want("f", "Light Feta")], get, TODAY);
    expect(out.products.map((p) => p.id)).toEqual(["1000101"]);
    expect(out.misses).toEqual([]);
  });
  it("asks once per item, also with an alternative buy name, and keeps the products that fit the alternative (#671)", async () => {
    const SAHNE: FxProduct[] = [
      { id: "1000301", title: "Beispiel Margarine 250g", current: 99 },
      { id: "1000302", title: "Probe Joghurt 500g", current: 89 },
    ];
    const { get, calls } = fakeGet({ [path("Butter")]: searchAnswer(SAHNE) }, ORIGIN);
    const out = await fetchReweRegular(MARKET, [{ ...want("a", "Butter"), alt: ["Margarine"] }], get, TODAY);
    expect(calls).toHaveLength(1);
    expect(out).toMatchObject({ status: "ok", misses: [], asked: ["a"] });
    expect(out.products.map((p) => p.id)).toEqual(["1000301"]);
  });
  it("unites the products of the main name and of the alternative", async () => {
    const MIXED: FxProduct[] = [
      { id: "1000311", title: "Beispiel Parmesan 100g", current: 199 },
      { id: "1000312", title: "Beispiel Pecorino 100g", current: 249 },
      { id: "1000313", title: "Probe Joghurt 500g", current: 89 },
    ];
    const { get, calls } = fakeGet({ [path("Parmesan")]: searchAnswer(MIXED) }, ORIGIN);
    const out = await fetchReweRegular(MARKET, [{ ...want("a", "Parmesan"), alt: ["Pecorino"] }], get, TODAY);
    expect(calls).toHaveLength(1);
    expect(out.products.map((p) => p.id).sort()).toEqual(["1000311", "1000312"]);
  });
  it("is a miss when no buy name fits, after the one request", async () => {
    const { get, calls } = fakeGet({ [path("Butter")]: searchAnswer(MILCH) }, ORIGIN);
    const out = await fetchReweRegular(MARKET, [{ ...want("a", "Butter"), alt: ["Margarine"] }], get, TODAY);
    expect(calls).toHaveLength(1);
    expect(out).toMatchObject({ status: "ok", products: [], misses: ["a"] });
  });
  it("sends nothing and is a miss for an item whose main name has no search words, as before", async () => {
    const { get, calls } = fakeGet({}, ORIGIN);
    const out = await fetchReweRegular(MARKET, [{ ...want("a", "()"), alt: ["Margarine"] }], get, TODAY);
    expect(calls).toEqual([]);
    expect(out).toMatchObject({ products: [], misses: ["a"] });
  });
  it("keeps every fitting product of the answer, not only the best three products (#671)", async () => {
    const ONIONS: FxProduct[] = [
      { id: "1000401", title: "Zwiebeln 1,5kg", current: 199 },
      { id: "1000402", title: "Gemüsezwiebeln 750g im Netz", current: 149 },
      { id: "1000403", title: "Zwiebel rot 500g im Netz", current: 129 },
      { id: "1000404", title: "Bio Demeter Speisezwiebeln 500g im Netz", current: 159 },
      { id: "1000405", title: "Süße Zwiebeln ca. 300g", current: 249 },
      { id: "1000406", title: "Probe Joghurt 500g", current: 89 },
    ];
    const { get } = fakeGet({ [path("Zwiebeln")]: searchAnswer(ONIONS) }, ORIGIN);
    const out = await fetchReweRegular(MARKET, [want("z", "Zwiebeln")], get, TODAY);
    expect(out.products.map((p) => p.id).sort()).toEqual(["1000401", "1000402", "1000403", "1000404", "1000405"]);
  });
  it("keeps a product that falls into the fourth score band or lower (guards ALL_BANDS, #671)", async () => {
    // For "Zwiebeln": the first scores 100, the second 56 (three extra words and a compound), so its band is floor(44 / 12) = 3, behind the best three.
    const DEEP: FxProduct[] = [
      { id: "1000501", title: "Zwiebeln 1,5kg", current: 199 },
      { id: "1000502", title: "Frische Bio Demeter Gemüsezwiebeln aus regionalem Anbau 500g", current: 179 },
    ];
    const { get } = fakeGet({ [path("Zwiebeln")]: searchAnswer(DEEP) }, ORIGIN);
    const out = await fetchReweRegular(MARKET, [want("z", "Zwiebeln")], get, TODAY);
    expect(out.products.map((p) => p.id).sort()).toEqual(["1000501", "1000502"]);
  });
  it("remembers an item no product fits as a miss, and sends only the search words", async () => {
    const { get, calls } = fakeGet({ [path("Kardamom")]: searchAnswer(BUTTER) }, ORIGIN);
    const out = await fetchReweRegular(MARKET, [want("k", "Kardamom (grün, gemahlen)")], get, TODAY);
    expect(out.misses).toEqual(["k"]);
    expect(calls[0].url).toBe(`${ORIGIN}${path("Kardamom")}`);
  });
  it("asks every item it gets, also more than 40", async () => {
    const items = Array.from({ length: 45 }, (_, i) => want(`k${i}`, `Butter${"x".repeat(i)}`));
    const { get, calls } = fakeGet(Object.fromEntries(items.map((i) => [path(i.name), searchAnswer([])])), ORIGIN);
    await fetchReweRegular(MARKET, items, get, TODAY);
    expect(calls).toHaveLength(45);
  });
  it("sends nothing and is an error without a valid market id", async () => {
    const { get, calls } = fakeGet({}, ORIGIN);
    for (const id of ["../x", "", "12"]) {
      const out = await fetchReweRegular({ ...MARKET, id }, [want("a", "Butter")], get, TODAY);
      expect(out.status).toBe("error");
    }
    expect((await fetchReweRegular(null, [want("a", "Butter")], get, TODAY)).status).toBe("error");
    expect(calls).toEqual([]);
  });
  it("stops at a refusal and keeps no row; a web page where JSON is expected is a refusal too", async () => {
    const refused = fakeGet(
      { [path("Butter")]: searchAnswer(BUTTER), [path("Zwiebeln")]: new FetchFailure("blocked", "403") },
      ORIGIN,
    );
    const out = await fetchReweRegular(
      MARKET,
      [want("a", "Butter"), want("b", "Zwiebeln"), want("c", "Milch")],
      refused.get,
      TODAY,
    );
    expect(out).toMatchObject({ status: "blocked", products: [] });
    expect(refused.calls).toHaveLength(2);
    const page = fakeGet({ [path("Butter")]: "<html><title>Access denied</title></html>" }, ORIGIN);
    const second = await fetchReweRegular(MARKET, [want("a", "Butter"), want("b", "Milch")], page.get, TODAY);
    expect(second.status).toBe("blocked");
    expect(page.calls).toHaveLength(1);
  });
  it("keeps what it read when the limit is reached or one answer times out", async () => {
    for (const kind of ["limit", "cancelled", "timeout", "offline", "server", "tooLarge"] as const) {
      const { get } = fakeGet(
        { [path("Butter")]: searchAnswer(BUTTER), [path("Zwiebeln")]: new FetchFailure(kind, "x") },
        ORIGIN,
      );
      const out = await fetchReweRegular(MARKET, [want("a", "Butter"), want("b", "Zwiebeln")], get, TODAY);
      expect(out.status).toBe("partial");
      expect(out.products.length).toBeGreaterThan(0);
      // Only the item whose answer was read counts as asked (#483).
      expect(out.asked).toEqual(["a"]);
    }
  });
  it("is offline, not partial, when the first answer is already lost", async () => {
    const { get } = fakeGet({ [path("Butter")]: new FetchFailure("offline", "x") }, ORIGIN);
    expect((await fetchReweRegular(MARKET, [want("a", "Butter")], get, TODAY)).status).toBe("offline");
  });
  it("ends changed at the first answer that is not understood when none was read before, however few items are due (ADR 0018 Errors)", async () => {
    const { get, calls } = fakeGet({ [path("Butter")]: '{"x":1}', [path("Zwiebeln")]: "[]" }, ORIGIN);
    const out = await fetchReweRegular(MARKET, [want("a", "Butter"), want("b", "Zwiebeln")], get, TODAY);
    expect(out).toMatchObject({ status: "changed", products: [] });
    expect(calls).toHaveLength(1);
    const single = fakeGet({ [path("Butter")]: '{"x":1}' }, ORIGIN);
    const one = await fetchReweRegular(MARKET, [want("a", "Butter")], single.get, TODAY);
    expect(one).toMatchObject({ status: "changed", products: [] });
    expect(one.misses).toBeUndefined();
  });
  it("ends changed, nothing kept, when more answers are not understood than were read", async () => {
    const answers = { [path("Butter")]: searchAnswer(BUTTER), [path("Zwiebeln")]: "[]", [path("Milch")]: "{}" };
    const { get, calls } = fakeGet({ ...answers, [path("Salz")]: searchAnswer(BUTTER) }, ORIGIN);
    const items = ["Butter", "Zwiebeln", "Milch", "Salz"].map((n) => want(n.toLowerCase(), n));
    const out = await fetchReweRegular(MARKET, items, get, TODAY);
    expect(out).toMatchObject({ status: "changed", products: [] });
    expect(calls).toHaveLength(3);
  });
  it("is partial when one answer is unreadable among readable ones, without a miss for that item", async () => {
    const { get } = fakeGet({ [path("Butter")]: searchAnswer(BUTTER), [path("Zwiebeln")]: '{"x":1}' }, ORIGIN);
    const out = await fetchReweRegular(MARKET, [want("a", "Butter"), want("b", "Zwiebeln")], get, TODAY);
    expect(out.status).toBe("partial");
    expect(out.misses).toEqual([]);
    expect(out.asked).toEqual(["a"]);
  });
  it("says to search for the market again when its search answers 404 or 410, with no rows and no miss", async () => {
    const { get } = fakeGet({}, ORIGIN);
    const out = await fetchReweRegular(MARKET, [want("a", "Butter"), want("b", "Zwiebeln")], get, TODAY);
    expect(out).toMatchObject({ status: "error", products: [], marketGone: true });
    expect(out.note).toMatch(/search for the market again/);
    expect(out.misses).toBeUndefined();
    expect(out.urls).toHaveLength(1);
  });
  it("gives the item without search words a miss and sends nothing for it", async () => {
    const { get, calls } = fakeGet({}, ORIGIN);
    const out = await fetchReweRegular(MARKET, [want("a", "()")], get, TODAY);
    expect(out.misses).toEqual(["a"]);
    expect(calls).toEqual([]);
  });
});
