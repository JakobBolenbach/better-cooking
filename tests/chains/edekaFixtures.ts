// Self-written pages with the structure of edeka.de's market search and offer page (server-rendered HTML), and invented markets and products: names,
// ids, addresses and prices are made up, no text of the real pages is copied.

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const json = (v: unknown): string => esc(JSON.stringify(v));

export interface FxMarket {
  id?: string;
  name: string;
  address: string;
  lat?: string;
  lng?: string;
  /** The box links the market's offer page. */
  offers?: boolean;
}

export const MARKETS: FxMarket[] = [
  {
    id: "700101",
    name: "EDEKA Beispiel",
    address: "Musterweg 1, 50667 Beispielstadt",
    lat: "50.94",
    lng: "6.96",
    offers: true,
  },
  {
    id: "700102",
    name: "Probe & Co",
    address: "Testallee 22, 50668 Beispielstadt",
    lat: "50.95",
    lng: "6.98",
    offers: true,
  },
  // No market page (no id): cannot be asked for offers.
  { name: "Ohne Seite", address: "Nirgends 3, 50667 Beispielstadt", lat: "50.9", lng: "6.9" },
  // A market page without an offer page.
  { id: "700103", name: "Ohne Angebote", address: "Leerweg 4, 50667 Beispielstadt", lat: "50.91", lng: "6.91" },
];

function box(m: FxMarket, n: number): string {
  const track = json(["select_market", { market_name: m.name, market_gln: `431000000000${n}` }]);
  const links = [
    m.offers ? `<a href="/maerkte/${m.id}/angebote" class="x"><span>Angebote</span></a>` : "",
    m.id ? `<a href="/maerkte/${m.id}/" class="x" data-tracking-event="${track}"><span>Zur Marktseite</span></a>` : "",
  ].join("\n");
  const marker = m.lat ? `<map-marker lat="${m.lat}" lng="${m.lng}" class="hidden"></map-marker>` : "";
  return `<li id="results-00000000-0000-4000-8000-00000000000${n}" class="theme-white">
<disclosure-panel data-tracking-event="${track}">
<button aria-expanded="false"><span><span>${esc(m.name)}</span><address class="a">${esc(m.address)}</address></span></button>
<div role="region"><address>${esc(m.address)}</address>${links}${marker}</div>
</disclosure-panel>
</li>`;
}

/** The search result page for the given markets (the count line and the list, as the real page has them). */
export function searchPage(markets: FxMarket[] = MARKETS): string {
  return `<!DOCTYPE html><html lang="de"><body>
<span>Anzahl der Suchergebnisse: ${markets.length}</span>
<h2 id="search-results-headline">Suchergebnisse (${markets.length})</h2>
<ul id="search-results-markets-list" phx-update="stream">
${markets.map((m, n) => box(m, n + 1)).join("\n")}
</ul></body></html>`;
}

/**
 * One result in the shape of 15.12.2026: no link to the market page; the offer link (no trailing slash) and the marker sit in a detail part about 20 KB
 * after the start of the result, behind the `select-as-favorite` element. `padding` is the filler between them.
 */
export function newShapeBox(m: FxMarket, n: number, padding = 20_000): string {
  const track = json(["select_market", { market_name: m.name, market_gln: `431000000000${n}` }]);
  const uid = `00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`;
  const pad = `<div class="filler">${"<span>Ö</span>".repeat(Math.ceil(padding / 14))}</div>`;
  const link = m.offers ? `<a href="/maerkte/${m.id}/angebote" class="x"><span>Angebote</span></a>` : "";
  const marker = m.lat ? `<map-marker lat="${m.lat}" lng="${m.lng}" class="hidden"></map-marker>` : "";
  return `<li id="results-${uid}" class="theme-white">
<disclosure-panel data-tracking-event="${track}">
<button aria-expanded="false"><span><span>${esc(m.name)}</span><address class="a">${esc(m.address)}</address></span></button>
<div role="region">${pad}<select-as-favorite id="favorite-market-${uid}"></select-as-favorite>${link}${marker}</div>
</disclosure-panel>
</li>`;
}

export function newShapePage(markets: FxMarket[], padding?: number): string {
  return `<!DOCTYPE html><html lang="de"><body>
<span>Anzahl der Suchergebnisse: ${markets.length}</span>
<ul id="search-results-markets-list" phx-update="stream">
${markets.map((m, n) => newShapeBox(m, n + 1, padding)).join("\n")}
</ul></body></html>`;
}

export interface FxOffer {
  id?: string;
  title: string;
  /** "Festpreis", "Rabattierter Preis" or none; the price in the page's own format. */
  fixed?: { label?: "Festpreis" | "Rabattierter Preis"; price: string };
  app?: string;
  pack?: string;
  /** Lines of the dialog's price-per-unit block, in the order the page has them. */
  base?: string[];
  category?: string;
  /** Raw tracking JSON price (not used by the parser). */
  jsonPrice?: number | null;
}

let counter = 0;
const uuid = (): string => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;

function dialog(o: FxOffer): string {
  const id = o.id ?? uuid();
  const track = json([
    "view_promotion",
    {
      promotion_item_name: o.title,
      promotion_item_category: o.category ?? "Grundnahrung",
      promotion_item_price: o.jsonPrice === undefined ? 1 : o.jsonPrice,
      promotion_item_expiration_date: "2026-12-05T00:00:00Z",
      promotion_type: "OFFER",
    },
  ]);
  const prices = [
    o.app
      ? `<div aria-hidden="true"><span>${o.app}</span><span>App</span></div><span>App Preis von ${o.app}€</span>`
      : "",
    o.fixed
      ? `<div aria-hidden="true"><span>${o.fixed.price}</span></div><span>${o.fixed.label ?? "Festpreis"} von ${o.fixed.price}€</span>`
      : "",
  ].join("");
  return `<article><h2><a href="#angebot-${id}" aria-controls="dialog-angebot-${id}"><span>Angebot:</span> ${esc(o.title)}</a></h2></article>
<dialog id="dialog-angebot-${id}" aria-modal="true" data-tracking-event="${track}">
<header><h1 id="dialog-headline-dialog-angebot-${id}"></h1></header>
<div><div><div>
<h3><span>Angebot:</span>
 ${esc(o.title)}
</h3>
<div>${prices}</div>
${o.pack ? `<p><span>\n ${esc(o.pack)}\n </span></p>` : ""}
${o.base?.length ? `<span>\n${o.base.join("<br>\n")}\n</span>` : ""}
</div></div></div>
</dialog>`;
}

export const OFFERS: FxOffer[] = [
  { title: "Beispiel Gurke", fixed: { price: "0.85" }, pack: "je Stück", jsonPrice: 0.85 },
  {
    title: "Probe Milchdrink",
    app: "0.95",
    fixed: { label: "Rabattierter Preis", price: "1.15" },
    pack: "diverse Sorten, 330ml",
    base: ["Grundpreis mit App: 1l = € 2,74", "Grundpreis ohne App: 1l = € 3,39"],
    jsonPrice: 0.95,
  },
  {
    title: "Muster Schokolade",
    fixed: { label: "Rabattierter Preis", price: "1.39" },
    pack: "diverse Sorten, 90g",
    base: ["Grundpreis: 1kg = € 15,40"],
    jsonPrice: null,
  },
  { title: "Nur App Joghurt", app: "0.45", pack: "175 g", base: ["Grundpreis mit App: 1 kg = 2,60"] },
  { title: "Test Spülmittel", fixed: { price: "1.29" }, pack: "500 ml", category: "Drogerie" },
  { title: "Test Hundefutter", fixed: { price: "0.79" }, pack: "400 g", category: "Tiernahrung" },
  { title: "Erfundenes Spielzeug", fixed: { price: "9.99" }, category: "Non-Food" },
];

export interface PageOptions {
  offers?: FxOffer[];
  market?: string;
  /** The validity line as "dd.mm.yyyy" pair; false leaves the line out. */
  validity?: [string, string] | false;
  marketLink?: boolean;
}

/** The offer page of a market. Week and market are invented ("30.11.2026" to "05.12.2026" is the week the tests use as "today"). */
export function offersPage(o: PageOptions = {}): string {
  const [from, until] = o.validity === false ? ["", ""] : (o.validity ?? ["30.11.2026", "05.12.2026"]);
  const id = o.market ?? "700101";
  return `<!DOCTYPE html><html lang="de"><body>
<section><h2>Angebote der Woche bei EDEKA Beispiel</h2>
${
  o.validity === false ? "" : `<p>\n Gültig vom\n <strong>${from}</strong>\n bis zum\n <strong>${until}</strong>.\n</p>`
}
${o.marketLink === false ? "" : `<p>Marktadresse:\n <a href="/maerkte/${id}/">\n EDEKA Beispiel, Musterweg 1, 50667 Beispielstadt\n </a></p>`}
<p>Firmensitz: Beispiel Handels GmbH, Musterweg 1, 50667 Beispielstadt</p></section>
<ul>${(o.offers ?? OFFERS).map((x) => `<li>${dialog(x)}</li>`).join("\n")}</ul>
</body></html>`;
}
