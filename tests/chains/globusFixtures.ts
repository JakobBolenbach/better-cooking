// Self-written pages in the structure of the Globus site (flyer JSON, store pages, search suggestion), with invented products, for
// tests/chains/globus*.test.ts. The structure follows the real pages (checked 02.12.2026); no text, name or number of the real site is copied.

export interface FlyerArticle {
  id: string;
  title: string;
  /** The price text as the flyer writes it ("1,99 €"). */
  price: string;
  menge?: string;
  subtitle?: string;
  dsp?: string;
  begin?: string;
  end?: string;
}

/** An article as the flyer has it: positions, colours and more fields that the parser must ignore. */
export const article = (a: FlyerArticle): Record<string, unknown> => ({
  article_id: a.id,
  top: "242.76",
  left: "259.82",
  width: 68.8,
  height: 6,
  title: `${a.title} `,
  subtitle: a.subtitle ?? "",
  menge: a.menge ?? "",
  dsp: a.dsp ?? "",
  price: a.price,
  mgprice: "",
  priceinfo: "",
  custom: "",
  price_color: "red",
  begin: a.begin ?? "2026-12-07",
  end: a.end ?? "2026-12-12",
  discountPercent: "",
});

export interface FlyerPage {
  name: string;
  /** Every article is written once per hotspot, as the real file does (`hotspots`, default 2). */
  articles: FlyerArticle[];
  hotspots?: number;
}

/** The text of a `pageitems.json`. */
export function flyer(pages: FlyerPage[]): string {
  return JSON.stringify({
    pdf: "https://example.invalid/flyer.pdf",
    pages: pages.map((p, n) => ({
      page: n + 1,
      name: p.name,
      image: "https://example.invalid/page.jpg",
      articles: p.articles.flatMap((a) => Array.from({ length: p.hotspots ?? 2 }, () => article(a))),
      misc: [{ text: "*Unverbindliche Preisempfehlung des Herstellers", type: "text" }],
      overlays: [],
    })),
  });
}

export const FOOD_PAGE = "Obst/Gemüse & Frische";

/** A normal week of one store: four food articles (one with "statt", one with a suggested-price "statt"), one toy, one from-price. */
export function normalFlyer(): string {
  return flyer([
    {
      name: FOOD_PAGE,
      articles: [
        {
          id: "9001",
          title: "Beispiel-Haferflocken",
          price: "1,29 €",
          menge: "500 g",
          subtitle: "1 kg = 2.58",
          dsp: "statt 1,59 € nur ",
        },
        {
          id: "9002",
          title: "Probierkäse &#x00fc;berbacken",
          price: "2,49 €",
          menge: "je 150 g",
          subtitle: "Verschiedene Sorten, 1 kg = 16.60",
        },
        { id: "9003", title: "Testlimonade", price: "0.99 €", menge: "je 1 l", dsp: "statt 1,49* € nur " },
        {
          id: "9004",
          title: "Musterkohlrabi",
          price: "0,55 €",
          menge: "je Stück",
          subtitle: "Ursprung Nirgendwo, KL I",
          begin: "2026-12-07",
          end: "2026-12-19",
        },
      ],
    },
    {
      name: "Spielwaren1",
      articles: [{ id: "9101", title: "Beispiel-Spielset", price: "79,99 €", menge: "je Artikel" }],
    },
    { name: "Frische", articles: [{ id: "9005", title: "Beispiel-Kartenspiel", price: "8,99 €", menge: "ab" }] },
  ]);
}

/** maerkte.php: the side navigation links each flyer code to a town path (several links per code). */
export function marketsPage(entries: [code: string, slug: string][]): string {
  const links = entries
    .map(
      ([code, slug]) =>
        `<a data-available-in="${code}" tabindex="-1" href="/${slug}/aktuelles-prospekt.php" class="sideNavItem "><p>Aktuelles Prospekt</p></a>` +
        `<a data-available-in="${code}" tabindex="-1" href="/${slug}/kontakt.php" class="sideNavItem "><p>Kontakt</p></a>`,
    )
    .join("\n");
  return `<!DOCTYPE html><html><body><div class="allMarkets"></div><div class="sideNavItems">${links}</div></body></html>`;
}

export interface FixtureStore {
  slug: string;
  name: string;
  street: string;
  zip: string;
  town: string;
}

/** The product site's store list. */
export function storeList(stores: FixtureStore[]): string {
  const entries = stores
    .map(
      (s) => `<div class="row align-items-stretch mb-3 bg-white market-entry">
  <div class="col d-flex flex-column justify-content-between p-3 py-md-2">
    <div class="row"><div class="lead fw-bold text-primary">${s.name}</div>
    <div class="small fw-medium js-nf-market-opening-hours" data-nf-market-opening-hours="{&quot;Mon&quot;:{&quot;from&quot;:&quot;08:00&quot;}}"></div></div>
    <div class="row d-flex mt-2"><div class="col"><div>${s.street},</div><div>${s.zip} ${s.town}</div></div>
    <form class="col-auto" action="/netformic/markets/select/1044" method="POST"><button href="https://produkte.globus.de/${s.slug}" type="submit"><span>Auswählen</span></button></form></div>
  </div></div>`,
    )
    .join("\n");
  return `<!DOCTYPE html><html><body><main>${entries}</main></body></html>`;
}

export const STORES: FixtureStore[] = [
  { slug: "musterstadt", name: "Musterstadt", street: "Beispielweg 1", zip: "44100", town: "Musterstadt" },
  { slug: "beispieldorf", name: "Beispieldorf", street: "Testallee 22", zip: "44250", town: "Beispieldorf-Nord" },
  { slug: "altstadt-neustadt", name: "Altstadt-Neustadt", street: "Ringstraße 3", zip: "55500", town: "Altstadt" },
];
export const CODES: [string, string][] = [
  ["mus", "musterstadt"],
  ["bei", "beispieldorf"],
  ["i-n", "altstadt"],
];

export interface SuggestProduct {
  id?: string;
  name: string;
  price: string;
  unit?: string;
  category?: string[];
}

/** The answer of /suggest: a fragment with the products, or the "no result" line. */
export function suggest(products: SuggestProduct[]): string {
  const items = products
    .map((p) => {
      const meta = JSON.stringify({
        id: p.id ?? "",
        name: p.name,
        category: p.category ?? ["Menü", "Vorrat"],
        price: "1.00",
        currency: "EUR",
      });
      return `<li class="search-suggest-product js-result">
  <input type="hidden" data-etracker-search-suggest-product='${meta.replace(/'/g, "\\u0027")}'>
  <a href="https://produkte.globus.de/musterstadt/vorrat/${p.id ?? "0"}/beispiel?etcc_cu=onsite" title="${p.name}" class="search-suggest-product-link">
    <div class="row"><div class="col-auto search-suggest-product-image-container"><img src="https://example.invalid/a.jpg" /></div>
    <div class="col search-suggest-product-name">
      ${p.name}
    </div>
    <div class="col-auto search-suggest-product-price"><span class="search-suggest-product-price"> ${p.price} </span>${
      p.unit ? `<br><small class="search-suggest-product-reference-price">(${p.unit})</small>` : ""
    }</div></div>
  </a></li>`;
    })
    .join("\n");
  const body = products.length
    ? `<ul class="search-suggest--products">${items}</ul>`
    : `<li class="search-suggest-no-result">Keine Suchergebnisse gefunden.</li>`;
  return `<div class="search-suggest js-search-result"><div class="search-suggest-container"><div class="search-suggest suggest-products"><h2>Produkte</h2>${body}</div></div></div>`;
}
