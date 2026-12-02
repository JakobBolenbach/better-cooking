// Self-written pages with the structure of fristo.de's market finder and market page, and invented drinks and markets.

export interface FxMarket {
  lng: string;
  lat: string;
  name: string;
  uid: number | string;
  street: string;
  zip: string;
  city: string;
  slug: string;
}

export const MARKETS: FxMarket[] = [
  {
    lng: "6.96",
    lat: "50.94",
    name: "FRISTO Getränkemarkt Beispielhausen",
    uid: 9001,
    street: "Musterweg 2",
    zip: "50667",
    city: "Beispielhausen",
    slug: "beispielhausen-musterweg-2",
  },
  {
    lng: "6.98",
    lat: "50.95",
    name: "FRISTO Getränkemarkt Probenau",
    uid: 9002,
    street: "Testallee 5",
    zip: "50668",
    city: "Probenau",
    slug: "probenau-testallee-5",
  },
  {
    lng: "10.00",
    lat: "53.55",
    name: "FRISTO Getränkemarkt Hamburg-Nord",
    uid: 9003,
    street: "Beispiel-Str. 52",
    zip: "20095",
    city: "Hamburg-Nord",
    slug: "hamburg-nord-beispiel-str-52-1",
  },
];

const quote = (s: string): string => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

/** The market finder page: the script with `marketslist=[]` first, then the filled list (as the real page has it). */
export function finderPage(markets: FxMarket[] = MARKETS): string {
  const rows = markets
    .map(
      (m) =>
        `[${quote(m.lng)},${quote(m.lat)},${quote(m.name)},${m.uid},${quote("https://www.google.com/maps/dir/?api=1&destination=x")},${quote(m.street)},${quote(m.zip)},${quote(m.city)},'01234/5678','Mo. - Sa. 08:00 - 20:00 Uhr    ',${quote(`/angebote-maerkte/marktfinder/marktdetail/${m.slug}/`)},pathToPinIcon,]`,
    )
    .join(",");
  return `<html><body><script>const pathToPinIcon="\\/_assets\\/x.png";let marketslist=[];</script><script>marketslist=[${rows}];var done=1;</script></body></html>`;
}

export interface FxBox {
  brand: string;
  name?: string;
  line?: string;
  price?: string;
}

const box = (b: FxBox, cls: string): string =>
  `<div class="${cls}"><div class="product-header"><h3>${b.brand}</h3>${b.name ? `<h4>${b.name}</h4>` : ""}</div>` +
  (b.line ? `<div class="product-text"><p>${b.line}</p></div>` : "") +
  `<div class="product-image"><img src="/fileadmin/x.png" alt=""/></div>` +
  (b.price ? `<div class="product-price">\n  ${b.price}\n</div>` : "") +
  `</div>`;

/** The permanent prices in the shape of the real page: brand in the first heading, the variety without a generic word in the second. */
export const PERMANENT: FxBox[] = [
  {
    brand: "Musterquelle",
    name: "Naturell",
    line: "6x 1,0 l | 0,92 €/l | 2,40 € Pfand",
    price: "5,49 &euro;",
  },
  {
    brand: "Bergquelle",
    name: "Medium",
    line: "12x 0,7 l | 0,48 €/l | 3,30 € Pfand",
    price: "3,99 &euro;",
  },
  {
    brand: "Brauhaus Muster",
    name: "Hell",
    line: "20x 0,5 l | 1,40 €/l | 3,10 € Pfand | Alk.: 4,9 % vol.",
    price: "13,99 &euro;",
  },
  { brand: "Musterperle", name: "Orangenlimonade", line: "12x 1,0 l | 0,90 €/l | 3,30 € Pfand", price: "10,99 &euro;" },
  { brand: "Musterperle", name: "Cola Mix", line: "12x 1,0 l | 0,95 €/l | 3,30 € Pfand", price: "11,49 &euro;" },
  { brand: "Probensaft", name: "Apfelsaft", line: "6x 1,0 l | 1,50 €/l | 2,40 € Pfand", price: "8,99 &euro;" },
];

export const HIGHLIGHTS: { title: string; box: FxBox }[] = [
  {
    title: "Wein-Highlight",
    box: {
      brand: "Casa Beispiel",
      name: "Rosso Probe",
      line: "0,75 l | 10,65€/l (30.11.2026 - 24.12.2026)",
      price: "7,99 &euro;",
    },
  },
  {
    title: "Spirituosen-Highlight",
    box: {
      brand: "MUSTERBRENNER - Single Malt",
      name: "10 Jahre",
      line: "0,7 l | Alk.:40 % vol. | 37,27€/l (30.11.2026 - 24.12.2026)",
      price: "26,09 &euro;",
    },
  },
];

export interface PageOptions {
  slug?: string;
  canonical?: string | null;
  permanent?: FxBox[];
  highlights?: typeof HIGHLIGHTS;
  heading?: string;
  extra?: string;
}

/** A market page: highlights sections, then "Auf Dauer günstig", then a block outside the sections with a product-like box (a job ad). */
export function marketPage(o: PageOptions = {}): string {
  const slug = o.slug ?? MARKETS[0].slug;
  const canonical = o.canonical === undefined ? slug : o.canonical;
  const highlights = (o.highlights ?? HIGHLIGHTS)
    .map(
      (h) =>
        `<div class="col"><h2 class="display-subline">\n ${h.title}\n</h2><div class="row"><div class="col-xxl-6">${box(h.box, "product")}</div></div></div>`,
    )
    .join("");
  const permanent = (o.permanent ?? PERMANENT).map((b) => box(b, "product slider-item")).join("\n");
  return (
    `<html><head><title>Markt</title>` +
    (canonical
      ? `<link rel="canonical" href="https://www.fristo.de/angebote-maerkte/marktfinder/marktdetail/${canonical}/" />`
      : "") +
    `</head><body><main id="page-content"><div class="maerkte-detail-offers">${highlights}</div>` +
    `<div id="long-time-cheap-produkte"><h2 class="display-subline">${o.heading ?? "Auf Dauer günstig"}</h2><div class="slider">${permanent}</div></div>` +
    `${o.extra ?? ""}<h2 class="theme-deco-line">Mehr entdecken</h2><div class="product"><h3>Verkäufer (m/w/d)</h3></div></main><footer></footer></body></html>`
  );
}
