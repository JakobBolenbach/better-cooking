// Self-written fixtures in the shape of the real Aldi Süd flyer files (trimmed, invented products): the flyer page, spreads.json and the
// hotspots_data.json of a page range. Nothing here is copied from the retailer.
import { FetchFailure } from "../../src/chains/types";
import { flyerUrl, hotspotsUrl, ORIGIN, ROOT_URL, spreadsUrl } from "../../src/chains/aldiSuedData";

export const TOKEN = "dG9rZW4rLy0x/Q==";
export const THIS = { slug: "kw49-26-op-mp", token: TOKEN };
export const NEXT = { slug: "kw50-26-op", token: "bmV4dC10b2tlbg==" };

/** The flyer page: the parts of the real HTML the parser reads (canonical address, cache token, validity sentence). */
export function flyerPage(
  slug: string,
  token: string,
  days = "Montag 30.11.2026 I Donnerstag 03.12.2026 I Samstag 05.12.2026",
): string {
  return `<!doctype html><html><head><meta name="description" content="Aktuelle Angebote für: ${days}" />
<script>window.__DATA={"slug":"${slug}","config":{"canonicalUrl":"https://prospekt.aldi-sued.de/${slug}/","publicationTitle":"Prospekt"},"cacheToken":"${token}"}</script></head><body></body></html>`;
}

/** spreads.json for page ranges such as ["1", "2-3"]: spreads with pages that have a number and, as in the real file, an image set to drop. */
export function spreads(ranges: string[]): string {
  return JSON.stringify(
    ranges.map((r) => ({
      pages: r
        .split("-")
        .map((n) => ({ number: Number(n), text: "Seitentext mit Preis 1,99", images: { at200: "/x/y.jpg" } })),
      originalPageNumbers: r.split("-").map(Number),
    })),
  );
}

export interface FxProduct {
  title?: unknown;
  brand?: unknown;
  price?: unknown;
  discountedPrice?: unknown;
  productType?: unknown;
  customLabel1?: unknown;
  customLabel2?: unknown;
  customLabel9?: unknown;
  webshopIdentifier?: unknown;
  id?: unknown;
}

/** A hotspot of type "product" with one product, as in the real file (description and photo fields included, to be dropped). */
export function productHotspot(p: FxProduct): Record<string, unknown> {
  return {
    id: 1,
    type: "product",
    title: "{first_product_title}",
    position: { left: 0.1, top: 0.2 },
    products: [
      {
        id: 7,
        title: "",
        description: "Lange Beschreibung, urheberrechtlich geschützt",
        removedFromFeed: false,
        photoUrls: "https://aldi-assets.example/bild.png",
        photoSharingUrl: "https://aldi-assets.example/teilen",
        webshopUrl: "https://www.aldi-sued.de/produkt/x",
        customLabel8: "je Packung",
        ...p,
      },
    ],
    coverImageUrls: { "200": "/images?src=x" },
  };
}

/** hotspots_data.json: the products plus the other hotspot types of the real file (page links, external links, an image, a recipe). */
export function hotspots(products: FxProduct[]): string {
  return JSON.stringify([
    { id: 2, type: "pageReference", title: null, pageNumber: "8" },
    ...products.map(productHotspot),
    { id: 3, type: "externalLink", title: "Website aufrufen", url: "https://www.aldi-sued.de/filialen?utm=x" },
    { id: 4, type: "image", title: null },
    {
      id: 5,
      type: "product",
      products: [
        {
          id: 9,
          title: "Regenbogen-Bowl",
          webshopIdentifier: "recipe-1",
          webshopUrl: "https://www.aldi-sued.de/rezepte/x",
        },
      ],
    },
  ]);
}

export const CLEMENTINEN: FxProduct = {
  title: "Clementinen",
  price: "1.49",
  discountedPrice: "1.29",
  webshopIdentifier: "266553_kw49",
  productType: "Obst - Zitrusfrüchte",
  customLabel1: "30.11.",
  customLabel2: "je 1-kg-Netz",
  customLabel9: "kg-Preis 1.29",
};
export const LACHS: FxProduct = {
  title: "Bio-Räucherlachs",
  brand: "MEERGUT",
  price: "3.99",
  discountedPrice: "2.69",
  webshopIdentifier: "300001_kw49",
  productType: "Gekühlter verzehrfertiger Fisch - Fisch/Meeresfrüchte",
  customLabel1: "30.11.",
  customLabel2: "je 100-g-Packung",
  customLabel9: "kg-Preis 26.90",
};
export const REIS: FxProduct = {
  title: "Langkornreis",
  price: "2.19",
  webshopIdentifier: "300002_kw49",
  productType: "Nährmittel - Reis",
  customLabel1: "3.12.",
  customLabel2: "je 1-kg-Packung",
  customLabel9: "kg-Preis 2.19",
};
/** No category (as many real food rows): food because the pack and the unit price are a volume; with a deposit. */
export const COLA: FxProduct = {
  title: "Beispiel-Cola",
  brand: "FANTASIA",
  price: "7.99",
  webshopIdentifier: "300003_kw49",
  customLabel1: "4.12.",
  customLabel2: "je 12 x 500 ml = 6-l-Packung",
  customLabel9: "l-Preis 1.33; zzgl. Pfand 0.25",
};
export const PLUESCH: FxProduct = {
  title: "Plüsch-Hase",
  price: "9.99",
  webshopIdentifier: "300004_kw49",
  productType: "Spielwaren - Plüsch",
  customLabel1: "30.11.",
};
export const BUCH: FxProduct = {
  title: "Wimmelbuch",
  price: "4.99",
  webshopIdentifier: "300005_kw49",
  customLabel1: "30.11.",
};
export const HUSTEN: FxProduct = {
  title: "Hustensirup",
  brand: "MULTINORM",
  price: "2.59",
  webshopIdentifier: "300006_kw49",
  customLabel2: "je 200-ml-Flasche",
  customLabel9: "l-Preis 12.95",
};
export const MINI_CAM: FxProduct = {
  title: "Mini Cam",
  price: "12.99",
  webshopIdentifier: "300007_kw49",
  customLabel1: "30.11.",
};

export const WEEK49_FOOD = [CLEMENTINEN, LACHS, REIS, COLA];
export const WEEK49_ALL = [...WEEK49_FOOD, PLUESCH, BUCH, HUSTEN, MINI_CAM];

export const PREVIEW_ROWS: FxProduct[] = [
  {
    ...CLEMENTINEN,
    title: "Mandarinen",
    webshopIdentifier: "266553_kw50",
    customLabel1: "7.12.",
    discountedPrice: "1.19",
  },
  { ...REIS, title: "Basmatireis", webshopIdentifier: "300090_kw50", customLabel1: "10.12." },
];

/** The table of a whole run for `fakeGet(table, ORIGIN)`: the root, the week's files, and (when given) next week's. */
export function runTable(
  ranges = ["1", "2-3"],
  perRange: FxProduct[][] = [WEEK49_ALL, []],
  next?: { ranges: string[]; perRange: FxProduct[][] },
): Record<string, string | FetchFailure> {
  const path = (url: string): string => url.replace(ORIGIN, "");
  const table: Record<string, string | FetchFailure> = {
    [path(ROOT_URL)]: flyerPage(THIS.slug, THIS.token),
    [path(spreadsUrl(THIS))]: spreads(ranges),
  };
  ranges.forEach((r, i) => (table[path(hotspotsUrl(THIS, r))] = hotspots(perRange[i] ?? [])));
  if (next) {
    table[path(flyerUrl(NEXT.slug))] = flyerPage(
      NEXT.slug,
      NEXT.token,
      "Montag 07.12.2026 I Donnerstag 10.12.2026 I Samstag 12.12.2026",
    );
    table[path(spreadsUrl(NEXT))] = spreads(next.ranges);
    next.ranges.forEach((r, i) => (table[path(hotspotsUrl(NEXT, r))] = hotspots(next.perRange[i] ?? [])));
  }
  return table;
}

/** The same products, all starting on `day` ("21.12."): a fixture of another week than the one its labels name. */
export const startingOn = <T extends { customLabel1?: unknown }>(products: readonly T[], day: string): T[] =>
  products.map((p) => ({ ...p, customLabel1: day }));
