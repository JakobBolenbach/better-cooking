import { describe, expect, it } from "vitest";
import { aldiNord, fetchAldiOffers, OFFERS_PATH, parseOffers, PREVIEW_PATH } from "../../src/chains/aldiNord";
import { offerWeek } from "../../src/chains/offerWeek";
import { FetchFailure } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { FOOD, nextPage, normalWeek, offersPage, WEEK, type FixtureProduct } from "./aldiNordFixtures";

const ORIGIN = "https://www.aldi-nord.de";
describe("parseOffers", () => {
  const read = parseOffers(normalWeek(), false)!;

  it("reads the food products of a page and drops the non-food blocks", () => {
    expect(read.seen).toBe(7);
    expect(read.products.map((p) => p.id)).toEqual(["101", "102", "103", "104", "105"]);
    expect(read.implausible).toBe(0);
  });

  it("reads the facts of a product", () => {
    const limo = read.products.find((p) => p.id === "103")!;
    expect(limo).toEqual({
      id: "103",
      title: "Beispiel-Limo",
      brand: "FANTASIA",
      price: 0.99,
      sizeText: "0,75-L-Flasche",
      unitPriceText: "1,32 EUR/l",
      deposit: 0.25,
      from: "2026-12-07",
      until: "2026-12-12",
      category: "Haltbare Produkte",
      kind: "offer",
    });
    expect(read.products[0]).toMatchObject({
      id: "101",
      earlier: 0.99,
      sizeText: "Stück",
      category: "Frische-Aktion: Obst & Gemüse",
    });
    expect(read.products[0].unitPriceText).toBeUndefined();
  });

  it("takes the days from the product's own promotion, else from its block", () => {
    expect(read.products.find((p) => p.id === "104")).toMatchObject({ from: "2026-12-10", until: "2026-12-16" });
    expect(read.products.find((p) => p.id === "105")).toMatchObject({ from: WEEK.start, until: WEEK.end });
  });

  it("keeps no image, description or other field", () => {
    const text = JSON.stringify(read.products);
    expect(text).not.toMatch(/http|scene7|image|Description|description/);
    for (const p of read.products)
      expect(
        Object.keys(p).every((k) =>
          [
            "id",
            "title",
            "brand",
            "price",
            "sizeText",
            "unitPriceText",
            "deposit",
            "from",
            "until",
            "earlier",
            "category",
            "kind",
            "preview",
          ].includes(k),
        ),
      ).toBe(true);
  });

  it("marks the rows of the preview page", () => {
    expect(parseOffers(normalWeek(), true)!.products.every((p) => p.preview === true)).toBe(true);
    expect(read.products.some((p) => p.preview)).toBe(false);
  });

  it("gives no unit price text for scales that are no kilo or litre price", () => {
    const page = offersPage(
      [
        { id: "1", name: "Waschmittel-Probe", price: 3.99, base: { value: 0.2, scale: "Anwendung" } },
        { id: "2", name: "Abtropf-Probe", price: 1.99, base: { value: 4.5, scale: "kg (ATG)" } },
      ],
      [{ start: WEEK.start, end: WEEK.end, blocks: [{ title: "Haltbare Produkte", ids: ["1", "2"] }] }],
    );
    const rows = parseOffers(page, false)!.products;
    expect(rows[0].unitPriceText).toBeUndefined();
    expect(rows[1].unitPriceText).toBe("4,50 EUR/kg");
  });

  it("does not drop a product that is in a food block and in a non-food block", () => {
    const page = offersPage(
      [{ id: "1", name: "Doppel-Probe", price: 1.5 }],
      [
        {
          start: WEEK.start,
          end: WEEK.end,
          blocks: [
            { title: "Küche", ids: ["1"] },
            { title: "Getränke", ids: ["1"] },
          ],
        },
      ],
    );
    expect(parseOffers(page, false)!.products[0].category).toBe("Getränke");
  });

  it("returns null when the data is not there", () => {
    expect(parseOffers("<html></html>", false)).toBeNull();
    expect(parseOffers(nextPage([["OTHER", {}]]), false)).toBeNull();
    expect(parseOffers(nextPage([["OFFER_GET", { categories: [] }]]), false)).toBeNull();
    expect(parseOffers('<script id="__NEXT_DATA__">{not json</script>', false)).toBeNull();
    expect(
      parseOffers('<script id="__NEXT_DATA__">{"props":{"pageProps":{"apiData":"{broken"}}}</script>', false),
    ).toBeNull();
  });
});

describe("parseOffers with hostile content", () => {
  const hostile: FixtureProduct[] = [
    { id: "1", name: "Hack <script>alert(1)</script> Nudeln", brand: "<img src=x onerror=1>FIRMA", price: 1.5 },
    { id: "2", name: "Zeile1\n# Überschrift\n- [ ] Aufgabe", price: 2 },
    { id: "3", name: "Pipe | Zelle [[Link]] ![[Embed]]", unit: "500-g-Packung‮", price: 2 },
    { id: "4", name: "x".repeat(500), brand: "B".repeat(500), unit: "u".repeat(500), price: 2 },
    { id: "5", name: "Preis als Text", price: "1,99" },
    { id: "6", name: "Negativ", price: -3 },
    { id: "7", name: "Riesig", price: 9999 },
    { id: "8", name: "Unendlich", price: Infinity },
    { id: "9", name: "Datum falsch", price: 1, from: "2026-02-31", until: "morgen" },
  ];
  const page = offersPage(hostile, [
    { start: WEEK.start, end: WEEK.end, blocks: [{ title: "Haltbare Produkte", ids: hostile.map((p) => p.id) }] },
  ]);
  const read = parseOffers(page, false)!;

  it("returns plain one-line text with a cap", () => {
    for (const p of read.products) {
      for (const text of [p.title, p.brand ?? "", p.sizeText ?? ""]) {
        expect(text).not.toMatch(/[\n\r<>‮]/);
      }
      expect(p.title.length).toBeLessThanOrEqual(120);
      expect((p.brand ?? "").length).toBeLessThanOrEqual(60);
      expect((p.sizeText ?? "").length).toBeLessThanOrEqual(60);
    }
    expect(read.products[0].title).toBe("Hack alert(1) Nudeln");
    expect(read.products[1].title).toBe("Zeile1 # Überschrift - [ ] Aufgabe");
  });

  it("leaves pipes and wiki links as text for the writer to escape, but never as a line start", () => {
    expect(read.products[2].title).toBe("Pipe | Zelle [[Link]] ![[Embed]]");
    for (const p of read.products) expect(p.title).not.toMatch(/^(#|- |\[\[)/);
  });

  it("rejects prices that are text, negative, huge or infinite, and counts them", () => {
    expect(read.products.map((p) => p.id)).toEqual(["1", "2", "3", "4", "9"]);
    expect(read.implausible).toBe(4);
  });

  it("drops dates that are not real", () => {
    const row = read.products.find((p) => p.id === "9")!;
    expect(row.from).toBeUndefined();
    expect(row.until).toBeUndefined();
  });

  it("is not fooled by a closing script tag inside a value", () => {
    const p = offersPage(
      [{ id: "1", name: "</script><script>evil()</script>", price: 1 }],
      [{ start: WEEK.start, end: WEEK.end, blocks: [{ title: "Getränke", ids: ["1"] }] }],
    );
    expect(parseOffers(p, false)!.products[0].title).toBe("evil()");
  });
});

const TODAY = "2026-12-08";

describe("fetchAldiOffers", () => {
  const week = normalWeek();
  const next = offersPage(FOOD.slice(0, 2), [
    { start: "2026-12-14", end: "2026-12-19", blocks: [{ title: "Haltbare Produkte", ids: ["101", "102"] }] },
  ]);

  it("reads this week and the preview with two requests, in order", async () => {
    const { get, calls } = fakeGet({ [OFFERS_PATH]: week, [PREVIEW_PATH]: next });
    const out = await fetchAldiOffers(get, TODAY);
    expect(out.status).toBe("ok");
    expect(calls.map((c) => c.url)).toEqual([`${ORIGIN}${OFFERS_PATH}`, `${ORIGIN}${PREVIEW_PATH}`]);
    expect(out.urls).toEqual(calls.map((c) => c.url));
    expect(out.products.filter((p) => !p.preview)).toHaveLength(5);
    expect(out.products.filter((p) => p.preview).map((p) => p.from)).toEqual(["2026-12-14", "2026-12-14"]);
    expect(out.week).toEqual({ from: "2026-12-07", until: "2026-12-12" });
  });

  it("states the week of the categories, not the days of promotions that run into the next week", async () => {
    // Product 104 runs Thursday to Wednesday (until 12-16), as promotions do on the real page.
    const out = await fetchAldiOffers(fakeGet({ [OFFERS_PATH]: week }).get, TODAY);
    expect(out.products.find((p) => p.id === "104")?.until).toBe("2026-12-16");
    expect(out.week).toEqual({ from: "2026-12-07", until: "2026-12-12" });
  });

  it("falls back to Monday to Sunday around today when no category contains today", () => {
    expect(offerWeek([], "2026-12-06")).toEqual({ from: "2026-11-30", until: "2026-12-06" });
    expect(offerWeek([{ from: "2026-12-07", until: "2026-12-12" }], "2026-12-13")).toEqual({
      from: "2026-12-07",
      until: "2026-12-13",
    });
    expect(offerWeek([], "not a day")).toBeUndefined();
  });

  it("ignores permanent category ranges when it states the week", () => {
    const page = offersPage(FOOD.slice(0, 1), [
      { start: "2026-01-01", end: "2026-12-31", blocks: [{ title: "Immer da", ids: ["101"] }] },
    ]);
    expect(parseOffers(page, false)!.ranges).toEqual([]);
  });

  it("leaves out preview rows that repeat this week or start inside it, and ids stay unique", async () => {
    const out = await fetchAldiOffers(fakeGet({ [OFFERS_PATH]: week, [PREVIEW_PATH]: week }).get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.products.filter((p) => p.preview)).toEqual([]);
    const ids = out.products.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    // A preview that is a different week is kept even when it shares a product id with this week.
    const later = offersPage(FOOD.slice(0, 2), [
      { start: "2026-12-14", end: "2026-12-19", blocks: [{ title: "Haltbare Produkte", ids: ["101", "102"] }] },
    ]);
    const kept = await fetchAldiOffers(fakeGet({ [OFFERS_PATH]: week, [PREVIEW_PATH]: later }).get, TODAY);
    expect(kept.products.filter((p) => p.preview).map((p) => p.id)).toEqual(["101-2026-12-14", "102-2026-12-14"]);
    expect(new Set(kept.products.map((p) => p.id)).size).toBe(kept.products.length);
  });

  it("gives one row per id when a product lists the same promotion more than once", () => {
    const page = offersPage(
      [{ ...FOOD[0], repeatPromo: 3 }],
      [{ start: WEEK.start, end: WEEK.end, blocks: [{ title: "Frische", ids: ["101"] }] }],
    );
    expect(parseOffers(page, false)!.products.map((p) => p.id)).toEqual(["101", "101-2026-12-07"]);
  });

  it("treats a missing preview (404) as not published yet", async () => {
    const out = await fetchAldiOffers(fakeGet({ [OFFERS_PATH]: week }).get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.products.every((p) => !p.preview)).toBe(true);
  });

  it("is blocked, with no rows, when the preview is refused", async () => {
    const refused = await fetchAldiOffers(
      fakeGet({ [OFFERS_PATH]: week, [PREVIEW_PATH]: new FetchFailure("blocked", "403") }).get,
      TODAY,
    );
    expect(refused.status).toBe("blocked");
    expect(refused.products).toEqual([]);
  });

  it("keeps this week, with a note only, when the preview is offline or unreadable", async () => {
    const offline = await fetchAldiOffers(
      fakeGet({ [OFFERS_PATH]: week, [PREVIEW_PATH]: new FetchFailure("offline", "no connection") }).get,
      TODAY,
    );
    expect(offline.status).toBe("ok");
    expect(offline.note).toMatch(/preview page was not read/);
    expect(offline.products).toHaveLength(5);
    const broken = await fetchAldiOffers(
      fakeGet({ [OFFERS_PATH]: week, [PREVIEW_PATH]: "<html>other</html>" }).get,
      TODAY,
    );
    expect(broken.status).toBe("ok");
    expect(broken.note).toMatch(/could not be read/);
    expect(broken.products).toHaveLength(5);
  });

  it("maps failures of the current page to the outcome and writes nothing", async () => {
    for (const [kind, status] of [
      ["blocked", "blocked"],
      ["offline", "offline"],
      ["timeout", "offline"],
      ["tooLarge", "changed"],
    ] as const) {
      const out = await fetchAldiOffers(fakeGet({ [OFFERS_PATH]: new FetchFailure(kind, "x") }).get, TODAY);
      expect(out.status).toBe(status);
      expect(out.products).toEqual([]);
    }
  });

  it("says changed when the markers are missing, the page has no food or the prices are not plausible", async () => {
    expect((await fetchAldiOffers(fakeGet({ [OFFERS_PATH]: "<html>new design</html>" }).get, TODAY)).status).toBe(
      "changed",
    );
    expect((await fetchAldiOffers(fakeGet({}).get, TODAY)).status).toBe("changed");
    const nonFood = offersPage(
      [{ id: "1", name: "Pullover-Probe", price: 9 }],
      [{ start: WEEK.start, end: WEEK.end, blocks: [{ title: "Damenmode", ids: ["1"] }] }],
    );
    expect((await fetchAldiOffers(fakeGet({ [OFFERS_PATH]: nonFood }).get, TODAY)).status).toBe("changed");
    const bad: FixtureProduct[] = Array.from({ length: 10 }, (_, i) => ({
      id: String(i),
      name: `P${i}`,
      price: i < 2 ? -1 : 1 + i,
    }));
    const page = offersPage(bad, [
      { start: WEEK.start, end: WEEK.end, blocks: [{ title: "Getränke", ids: bad.map((p) => p.id) }] },
    ]);
    const out = await fetchAldiOffers(fakeGet({ [OFFERS_PATH]: page }).get, TODAY);
    expect(out.status).toBe("changed");
    expect(out.note).toMatch(/not plausible/);
  });

  it("is the chain's fetchOffers, national, with the host allowlist of the chain", async () => {
    expect(aldiNord).toMatchObject({ id: "aldi-nord", hosts: ["www.aldi-nord.de"], needsMarket: false });
    const out = await aldiNord.fetchOffers(null, fakeGet({ [OFFERS_PATH]: week }).get, "2026-12-08");
    expect(out.status).toBe("ok");
  });

  it("only asks for the two offer pages", async () => {
    const { get, calls } = fakeGet({ [OFFERS_PATH]: week, [PREVIEW_PATH]: week });
    await fetchAldiOffers(get, TODAY);
    expect(
      calls.every((c) => [OFFERS_PATH, PREVIEW_PATH].includes(c.url.replace(ORIGIN, "")) && c.url.startsWith(ORIGIN)),
    ).toBe(true);
    expect(calls.every((c) => !c.options?.product)).toBe(true);
  });
});
