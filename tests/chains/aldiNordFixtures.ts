// Self-written pages in the structure of the Aldi Nord site (Next.js with `__NEXT_DATA__`), with invented products, for tests/chains/aldiNord.test.ts.
// The structure follows the real pages (checked 02.12.2026); no text, name or number of the real site is copied.

export interface FixtureProduct {
  id: string;
  name: string;
  brand?: string;
  unit?: string;
  price: number | string;
  strike?: number;
  base?: { value: number; scale: string };
  deposit?: number;
  from?: string;
  until?: string;
  /** No promotionPrices: the days come from the block. */
  noPromo?: boolean;
  /** The same promotion this many times in `promotionPrices` (default 1). */
  repeatPromo?: number;
}

export interface FixtureBlock {
  title: string;
  ids: string[];
}

export interface FixtureCategory {
  start: string;
  end: string;
  blocks: FixtureBlock[];
}

/** JSON in a script tag: `<` is written as < as Next.js does, so a value cannot close the tag. */
const embed = (value: unknown): string => JSON.stringify(value).replace(/</g, "\\u003c");

/** A page whose `apiData` holds the given entries (name and `res`). */
export function nextPage(entries: [string, unknown][], extra = ""): string {
  const apiData = JSON.stringify(entries.map(([name, res]) => [name, { req: { locale: "de" }, res }]));
  const data = { props: { pageProps: { page: "x", apiData } } };
  return `<!DOCTYPE html><html><head><title>Test</title></head><body><div>${extra}</div><script id="__NEXT_DATA__" type="application/json">${embed(data)}</script></body></html>`;
}

function algoliaProduct(p: FixtureProduct, week: { from: string; until: string }) {
  const price = typeof p.price === "number" ? p.price : p.price;
  const from = p.from ?? week.from;
  const until = p.until ?? week.until;
  const current = {
    priceValue: price,
    ...(p.strike ? { strikePrice: { strikePriceValue: p.strike } } : {}),
    basePrice: p.base ? [{ basePriceValue: p.base.value, basePriceScale: p.base.scale }] : [],
    validFrom: 1,
    validUntil: 2,
  };
  return {
    objectID: p.id,
    name: p.name,
    ...(p.brand ? { brandName: p.brand } : {}),
    salesUnit: p.unit ?? "Packung",
    shortDescription: "Description that must not be kept",
    longDescription: "Long description that must not be kept",
    assets: [{ type: "primary", url: "https://images.example.test/a.jpg" }],
    depositValue: p.deposit ?? 0,
    currentPrice: current,
    ...(p.noPromo
      ? {}
      : {
          promotionPrices: Array.from({ length: p.repeatPromo ?? 1 }, () => ({
            ...current,
            validFromLocalDate: from,
            validUntilLocalDate: until,
            validFrom: 3,
            validUntil: 4,
          })),
        }),
    categoryIDs: ["Angebote"],
  };
}

/** An offers page: the products in a map and the blocks with their category days. */
export function offersPage(products: FixtureProduct[], categories: FixtureCategory[]): string {
  const week = { from: categories[0]?.start ?? "2026-12-07", until: categories[0]?.end ?? "2026-12-12" };
  const algoliaDataMap = Object.fromEntries(products.map((p) => [p.id, algoliaProduct(p, week)]));
  const res = {
    algoliaDataMap,
    categories: categories.map((c) => ({
      title: "Aktion",
      startDate: c.start,
      endDate: c.end,
      content: [
        ...c.blocks.map((b) => ({ title: b.title, type: "category", productIds: b.ids })),
        { title: null, type: "banner", productIds: [] },
      ],
    })),
    weekSwitchPer: "Sunday",
  };
  return nextPage([["OFFER_GET", res]]);
}

/** Invented products of a normal week: food in two blocks, one non-food block. */
export const WEEK = { start: "2026-12-07", end: "2026-12-12" };
export const FOOD: FixtureProduct[] = [
  { id: "101", name: "Testgurke", unit: "Stück", price: 0.79, strike: 0.99 },
  {
    id: "102",
    name: "Probe-Nudeln",
    brand: "MUSTERMANN",
    unit: "500-g-Packung",
    price: 0.89,
    base: { value: 1.78, scale: "kg" },
  },
  {
    id: "103",
    name: "Beispiel-Limo",
    brand: "FANTASIA",
    unit: "0,75-L-Flasche",
    price: 0.99,
    deposit: 0.25,
    base: { value: 1.32, scale: "Liter" },
  },
  { id: "104", name: "Wochenend-Kekse", unit: "300-g-Packung", price: 1.49, from: "2026-12-10", until: "2026-12-16" },
  { id: "105", name: "Block-Tage-Joghurt", unit: "150-g-Becher", price: 0.35, noPromo: true },
];
export const NON_FOOD: FixtureProduct[] = [
  { id: "201", name: "Beispiel-Pullover", unit: "Stück", price: 12.99 },
  { id: "202", name: "Testlampe", unit: "Stück", price: 7.99 },
];
export const FOOD_BLOCKS: FixtureBlock[] = [
  { title: "Frische-Aktion: Obst & Gemüse", ids: ["101"] },
  { title: "Haltbare Produkte", ids: ["102", "103", "104", "105"] },
];
export const NON_FOOD_BLOCKS: FixtureBlock[] = [
  { title: "Damenmode", ids: ["201"] },
  { title: "Wohnen", ids: ["202"] },
];

export function normalWeek(): string {
  return offersPage(
    [...FOOD, ...NON_FOOD],
    [
      { start: WEEK.start, end: WEEK.end, blocks: FOOD_BLOCKS },
      { start: WEEK.start, end: "2026-12-09", blocks: NON_FOOD_BLOCKS },
    ],
  );
}

/** A product page: JSON-LD Product/Offer and the `PRODUCT_DETAIL_GET` data. */
export interface PageOptions {
  id: string;
  name: string;
  brand?: string;
  price: number | string;
  unit?: string;
  base?: { value: number; scale: string };
  deposit?: number;
  /** An offer running on this day: the page shows the offer price. */
  promo?: { from: string; until: string; strike?: number };
  /** Leave out the PRODUCT_DETAIL_GET data (only the JSON-LD stays). */
  noApi?: boolean;
  /** Leave out the JSON-LD Product (only the page data stays). */
  noLd?: boolean;
}

export function productPage(o: PageOptions): string {
  const ld = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: o.name,
    image: ["https://images.example.test/p.jpg"],
    description: "Description that must not be kept",
    sku: o.id,
    brand: { "@type": "Brand", ...(o.brand ? { name: o.brand } : {}) },
    offers: {
      "@type": "Offer",
      url: `https://www.aldi-nord.de/produkt/x-${o.id}-${o.id}`,
      priceCurrency: "EUR",
      price: o.price,
    },
  };
  const product = {
    objectID: o.id,
    name: o.name,
    ...(o.brand ? { brandName: o.brand } : {}),
    salesUnit: o.unit ?? "Packung",
    depositValue: o.deposit ?? 0,
    currentPrice: {
      priceValue: o.price,
      ...(o.promo?.strike ? { strikePrice: { strikePriceValue: o.promo.strike } } : {}),
      basePrice: o.base ? [{ basePriceValue: o.base.value, basePriceScale: o.base.scale }] : [],
    },
    ...(o.promo
      ? {
          promotionPrices: [
            { priceValue: o.price, validFromLocalDate: o.promo.from, validUntilLocalDate: o.promo.until },
          ],
        }
      : {}),
  };
  const breadcrumb = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [] };
  const blocks = [breadcrumb, ...(o.noLd ? [] : [ld])]
    .map((b) => `<script type="application/ld+json">${embed(b)}</script>`)
    .join("\n");
  const page = o.noApi
    ? "<html><head></head><body></body></html>"
    : nextPage([["PRODUCT_DETAIL_GET", { products: [product] }]]);
  return page.replace("</head>", `${blocks}</head>`);
}

/** A products sitemap with these paths (the structure of the real one). */
export function sitemap(paths: string[], host = "https://www.aldi-nord.de"): string {
  const urls = paths.map((p) => `<url>\n  <loc>${host}${p}</loc>\n</url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`;
}
