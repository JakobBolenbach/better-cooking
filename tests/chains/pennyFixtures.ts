// Self-written fixtures that copy the structure of the Penny pages (offers page with JSON-LD, REST tiles, market list) with invented products.

export interface FxOffer {
  slug: string;
  name: string;
  description?: string;
  price: string;
  from?: string;
  until?: string;
  app?: boolean;
  /** The address of the product; default `/angebote/<category>/<slug>`. */
  url?: string;
}

export interface FxSection {
  /** `data-category-name`. */
  name: string;
  /** The real page tags drugstore and plants "food" and the Friday section "false"; only "nonfood" is explicit. */
  type?: "food" | "nonfood" | "false";
  day?: string;
  title?: string;
  offers: FxOffer[];
}

const MON = { from: "2026-11-30", until: "2026-12-05" };

function catalog(s: FxSection, week: string, region: string): string {
  const day = s.day ?? "ab-montag";
  const id = `https://www.penny.de/angebote/${week}/${region}#${day}--${s.name}`;
  const items = s.offers.map((o, i) => ({
    "@type": "ListItem",
    position: i + 1,
    item: {
      "@type": "Product",
      "@id": `https://www.penny.de/angebote/${s.name}/${o.slug}#product`,
      name: o.name,
      description: o.description ?? "je 500 g",
      image: "https://cdn.penny.de/dam/fixture.png?impolicy=penny&imwidth=600",
      url: o.url ?? `https://www.penny.de/angebote/${s.name}/${o.slug}`,
      offers: {
        "@type": "Offer",
        price: o.price,
        priceCurrency: "EUR",
        availability: "https://schema.org/InStoreOnly",
        validFrom: o.from ?? MON.from,
        validThrough: o.until ?? MON.until,
        priceValidUntil: o.until ?? MON.until,
        ...(o.app ? { description: "Nur mit App" } : {}),
        seller: { "@id": "https://www.penny.de/#organization" },
      },
    },
  }));
  return JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "OfferCatalog",
        "@id": id,
        name: s.title ?? s.name,
        numberOfItems: items.length,
        itemListElement: items,
      },
    ],
  }).replace(/</g, "\\u003c");
}

/** The offers page of one week and region: an organization block, then one section with a catalog per category. */
export function offersPage(sections: FxSection[], week = "2026-49", region = "99Z-01-01"): string {
  const org = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [{ "@type": "Organization", name: "PENNY" }],
  });
  const body = sections
    .map((s) => {
      const day = s.day ?? "ab-montag";
      return `<section
id="${day}--${s.name}"
class="page-sector js-category-section"
data-category-type="${s.type ?? "food"}"
data-period-category="false"
data-category-name="${s.name}"
style="--category-offers-count: ${s.offers.length}"
>
<div class="offer-tile-placeholder"></div>
<script type="application/ld+json">${catalog(s, week, region)}</script>
</section>`;
    })
    .join("\n");
  return `<!DOCTYPE html><html><head><title>Angebote | PENNY.de</title><link rel="canonical" href="https://www.penny.de/angebote/${week}/${region}"/><script type="application/ld+json">${org}</script></head><body>
<span class="js-weeks" data-current-week="${week}" data-next-week="2026-50"></span>
${body}
</body></html>`;
}

export interface FxTile {
  slug: string;
  category: string;
  title?: string;
  price: string;
  benefitPrice?: string;
  basePrice?: string;
  original?: { price: string; type: string };
  crossOutPrice?: string;
  listPrice?: string;
  type?: string;
}

/** The answer of /.rest/offers/by-category/...: tiles, with a content teaser between them (no price). */
export function tilesJson(tiles: FxTile[]): string {
  const list: unknown[] = tiles.map((t) => ({
    title: `${t.title ?? t.slug}*`,
    type: t.type ?? "food",
    quantity: "je 500 g",
    price: t.price,
    basePrice: t.basePrice ?? null,
    ...(t.benefitPrice ? { benefitPrice: t.benefitPrice, benefitGroundPrice: "(1 kg = 1.00)" } : {}),
    ...(t.listPrice ? { listPrice: t.listPrice } : {}),
    ...(t.crossOutPrice ? { crossOutPrice: t.crossOutPrice } : {}),
    ...(t.original ? { originalPrice: t.original.price, originalPriceType: t.original.type } : {}),
    imageRendition: { tileMd: "https://cdn.penny.de/dam/x.png" },
    productData: '{"id":"x"}',
    linkHref: `/angebote/${t.category}/${t.slug}`,
    primaryType: "promoPlus",
  }));
  list.splice(1, 0, {
    mode: "manual",
    linkHref: "https://www.penny.de/aktionen/x",
    headline: "Gewinnspiel",
    primaryType: "contentTeaser",
  });
  return JSON.stringify({ offerTiles: list });
}

export interface FxMarket {
  id: string;
  name?: string;
  street?: string;
  zip: string;
  city: string;
  region?: string;
  nextRegion?: string;
  /** Coordinates as the list writes them (strings of 5 decimals); the default is a point in Germany. */
  lat?: unknown;
  lng?: unknown;
}

/** The market list /.rest/market: only the fields the parser reads, plus some it must ignore. */
export function marketList(markets: FxMarket[]): string {
  return JSON.stringify(
    markets.map((m) => ({
      wwIdent: m.id,
      wawi: "1",
      sellingRegion: m.region ?? "99Z-01-01",
      nextWeekSellingRegion: m.nextRegion ?? "",
      marketName: m.name ?? `Penny ${m.street ?? "Teststraße"}`,
      streetWithHouseNumber: m.street ?? "Teststraße 1",
      zipCode: m.zip,
      city: m.city,
      latitude: m.lat ?? "50.1",
      longitude: m.lng ?? "7.1",
      openingHours: [{ day: "Mo", open: "07:00" }],
    })),
  );
}

/** A normal week: food and non-food, an app offer with and one without a price without the app, a duplicate and a soft hyphen. */
export const NORMAL: FxSection[] = [
  {
    name: "top-angebote",
    title: "Top Angebote",
    offers: [
      {
        slug: "beispiel-haferflocken",
        name: "KÖLLN Beispiel-Haferflocken",
        description: "je 500 g (1 kg = 1.98)",
        price: "0.99",
      },
      {
        slug: "fantasia-nuss-creme",
        name: "FANTASIA Nuss-Creme",
        description: "je 400 g (1 kg = 5.48)",
        price: "2.19",
        app: true,
      },
      { slug: "weihnachtsbaum", name: "Beispiel Weihnachtsbaum", description: "je Stück", price: "17.99" },
    ],
  },
  {
    name: "obst-und-gemuese",
    title: "Obst & Gemüse",
    offers: [
      { slug: "orangen", name: "Orangen", description: "je 2-kg-Netz (1 kg = 1.11)", price: "2.22" },
      { slug: "beispiel-aepfel", name: "Beispiel Äpfel", description: "je 1-kg-Packung", price: "1.49²", app: true },
    ],
  },
  {
    name: "getraenke",
    title: "Getränke",
    offers: [
      {
        slug: "fantasia-limo",
        name: "FANTASIA Li\u00admo",
        description: "je 0,2 I (1 I = 2.50)",
        price: "0.50",
        from: "2026-12-03",
        until: "2026-12-05",
      },
      {
        slug: "orangen",
        name: "Orangen Saft",
        description: "je 1 l",
        price: "1.29",
        from: "2026-12-03",
        until: "2026-12-05",
      },
    ],
  },
  {
    name: "haushalt-und-wohnen",
    type: "nonfood",
    day: "ab-donnerstag",
    title: "Haushalt und Wohnen",
    offers: [
      { slug: "beispiel-kissen", name: "Beispiel Kissen", description: "je Stück", price: "12.99", from: "2026-12-03" },
    ],
  },
];

export const NORMAL_EXTRA: FxSection[] = [
  {
    name: "drogerie-und-haushalt",
    type: "food",
    title: "Drogerie & Haushalt",
    offers: [{ slug: "beispiel-zahncreme", name: "Beispiel Zahncreme", description: "je 75 ml", price: "0.99" }],
  },
  {
    name: "framstag",
    type: "false",
    day: "ab-freitag",
    title: "Framstag",
    offers: [
      {
        slug: "beispiel-hackfleisch",
        name: "Beispiel Rinderhackfleisch",
        description: "je 500 g (1 kg = 8.98)",
        price: "4.49",
        from: "2026-12-04",
        until: "2026-12-05",
      },
    ],
  },
];

export const NORMAL_TILES: Record<string, FxTile[]> = {
  // a food category without app offers: its tiles still show the struck-through earlier price
  getraenke: [
    { slug: "fantasia-limo", category: "getraenke", price: "0.50", original: { price: "0.79", type: "striketrough" } },
  ],
  "top-angebote": [
    {
      slug: "fantasia-nuss-creme",
      category: "top-angebote",
      price: "2.49",
      benefitPrice: "2.19²",
      basePrice: "(1 kg = 6.23)",
      listPrice: "3.29",
      original: { price: "3.49", type: "striketrough" },
    },
    // the real tiles say "food" for everything, Christmas trees included
    { slug: "weihnachtsbaum", category: "top-angebote", price: "17.99", type: "food" },
  ],
  "obst-und-gemuese": [
    // an app-only offer without a price without the app: the tile's price is the app price itself
    {
      slug: "beispiel-aepfel",
      category: "obst-und-gemuese",
      price: "1.49²",
      original: { price: "1.99", type: "uvp" },
      crossOutPrice: "2.49",
    },
  ],
};
