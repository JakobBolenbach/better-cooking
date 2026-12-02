// Self-written pages in the structure of filiale.kaufland.de (checked 02.12.2026) with invented products, for tests/chains/kaufland*.test.ts.
// The offers page carries `window.SSR['<id>'] = {component: 'OfferTemplate', props: {offerData: {cycles: [{categories: [{offers}]}]}}}` in a
// script block; the store's list is `[{klNr, dateFrom, dateTo}]`. No text, name or number of the real site is copied.

export interface FixtureOffer {
  klNr: string;
  title?: string | null;
  subtitle?: string | null;
  detailTitle?: string;
  price?: unknown;
  formattedOldPrice?: string | null;
  loyaltyFormattedPrice?: string | null;
  loyaltyFormattedOldPrice?: string | null;
  unit?: string;
  basePrice?: string | null;
  loyaltyBasePrice?: string | null;
  salesFrom?: string;
  salesTo?: string;
}

export interface FixtureCategory {
  name: string;
  displayName?: string;
  offers: FixtureOffer[];
}

export const WEEK = { from: "2027-02-01", until: "2027-02-06" };
export const NEXT = { from: "2027-02-08", until: "2027-02-13" };

/** An offer as the page writes it: every field the parser does not read is there too (images, descriptions), to see that none is taken. */
function offerJson(o: FixtureOffer): Record<string, unknown> {
  return {
    offerId: `ART.${o.klNr}_KAV.1`,
    dateFrom: "2027-01-31",
    dateTo: "2027-02-06",
    price: 1.99,
    discount: 10,
    unit: "je 500-g-Packg.",
    detailDescription: "Beschreibung, die nicht gelesen wird",
    listImage: "https://kaufland.media.schwarz/is/image/schwarz/test",
    detailImages: ["https://kaufland.media.schwarz/is/image/schwarz/test"],
    salesFrom: WEEK.from,
    salesTo: WEEK.until,
    label: "reducedPrice",
    ...o,
  };
}

/** The page: the state of the OfferTemplate in a script block, the way the site writes it (no `;` after the object). */
export function offersPage(categories: FixtureCategory[], opts: { component?: string; before?: string } = {}): string {
  const cats = categories.map((c) => ({
    name: c.name,
    displayName: c.displayName ?? c.name,
    main: false,
    offers: c.offers.map(offerJson),
  }));
  const state = {
    component: opts.component ?? "OfferTemplate",
    props: { weekData: {}, offerData: { cycles: [{ categories: cats }] } },
    config: {},
  };
  const json = JSON.stringify(state).replace(/<\/script/gi, "<\\/script");
  return `<!DOCTYPE html><html><head><title>Angebote</title></head><body><main><script>window.SSR = window.SSR || {}; ${opts.before ?? ""}window.SSR['0b1c2d3e-aaaa-bbbb-cccc-1234567890ab'] = ${json}</script><div class="k-product-tile">x</div></main></body></html>`;
}

const FOOD: FixtureOffer[] = [
  {
    klNr: "00100001",
    title: "Beispiel-Orangen ",
    price: 2.49,
    formattedOldPrice: "3.49",
    unit: "je 1,5-kg-Netz",
    basePrice: "(1 kg = 1.66)",
  },
  {
    klNr: "00100002",
    title: "FANTASIA",
    subtitle: "Haferdrink Probe ",
    price: 1.79,
    formattedOldPrice: "2.55",
    loyaltyFormattedPrice: "1.66*",
    unit: "je 1-l-Packg.",
  },
  { klNr: "00100003", title: "Beispiel-Butterkäse", price: 0.77, formattedOldPrice: "1.19", unit: "je 100 g" },
  {
    klNr: "00100004",
    title: "Beispiel-Kiwi, lose ",
    price: 0,
    loyaltyFormattedPrice: "0.29*",
    loyaltyFormattedOldPrice: "0.49",
    unit: "je Stück",
  },
];

/** A normal week: four food offers in their aisles, one non-food, the same orange again in a second category. */
export function normalWeek(): string {
  return offersPage([
    { name: "02_Obst__Gemuese__Pflanzen", displayName: "Obst, Gemüse, Pflanzen", offers: [FOOD[0], FOOD[3]] },
    { name: "03_Molkereiprodukte__Fette", displayName: "Molkereiprodukte, Fette", offers: [FOOD[1], FOOD[2]] },
    {
      name: "10_Elektro__Buero__Medien",
      displayName: "Elektro, Büro, Medien",
      offers: [{ klNr: "00100009", title: "Beispiel-Toaster", price: 19.99, unit: "je" }],
    },
    { name: "135_Foodknueller", displayName: "Unsere Knüller", offers: [FOOD[0]] },
  ]);
}

/** The store's list: the article numbers with their days. */
export const storeList = (numbers: string[]): string =>
  JSON.stringify(numbers.map((klNr) => ({ klNr, dateFrom: WEEK.from, dateTo: WEEK.until })));

/** A store's list with explicit periods (an article listed for this week and for the next). */
export const storeListPeriods = (entries: { klNr: string; from: string; until: string }[]): string =>
  JSON.stringify(entries.map((e) => ({ klNr: e.klNr, dateFrom: e.from, dateTo: e.until })));

/** The store file of `/.klstorebygeo.storeName=<id>.json`. */
export const storeJson = (id: string, over: Record<string, unknown> = {}): string =>
  JSON.stringify({
    n: id,
    lat: "51.0",
    lng: "7.0",
    cn: `Kaufland Beispielstadt-${id}`,
    p: "01234/5678",
    pc: "12345",
    sn: "Beispielweg 1",
    t: "Beispielstadt",
    wod: ["Monday|07:00|22:00"],
    friendlyUrl: `beispielstadt-${id.slice(2)}`,
    ...over,
  });

/** The sitemap: store pages and other pages of the site. */
export function sitemap(slugs: string[], extra = ""): string {
  const loc = (u: string) => `<url><loc>${u}</loc><changefreq>weekly</changefreq></url>`;
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${loc("https://filiale.kaufland.de/")}${slugs
    .map((s) => loc(`https://filiale.kaufland.de/service/filiale/${s}.html`))
    .join("")}${extra}</urlset>`;
}
