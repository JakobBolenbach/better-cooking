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
  const marker = m.lat
    ? `<map-marker lat="${m.lat}" lng="${m.lng}" class="hidden"><p>Markt auf der Karte</p></map-marker>`
    : "";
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
      ? `<div aria-hidden="true"><span>${o.fixed.price}</span></div><span>${o.fixed.label ?? "Festpreis"} von ${o.fixed.price}€${
          o.fixed.label === "Rabattierter Preis" ? " (Insgesamt -20% Rabatt)" : ""
        }</span>`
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
<p>Niedrigster Gesamtpreis der letzten 30 Tage: 0,99 €</p>
</div></div></div>
<div><p>Artikel sind in den mit dieser Werbung gekennzeichneten Märkten erhältlich.</p></div>
</dialog>`;
}

export const OFFERS: FxOffer[] = [
  { title: "Beispiel Gurke", fixed: { price: "0.69" }, pack: "aus Nirgendwo, Klasse I, Stück", jsonPrice: 0.69 },
  {
    title: "Probe Milchdrink",
    app: "0.59",
    fixed: { label: "Rabattierter Preis", price: "0.69" },
    pack: "versch. Sorten, 400ml",
    base: ["Grundpreis mit App: 1l = € 1,48", "Grundpreis ohne App: 1l = € 1,73"],
    jsonPrice: 0.59,
  },
  {
    title: "Muster Schokolade",
    fixed: { label: "Rabattierter Preis", price: "0.99" },
    pack: "versch. Sorten, 125g",
    base: ["Grundpreis: 1kg = € 7,92"],
    jsonPrice: null,
  },
  { title: "Nur App Joghurt", app: "0.49", pack: "150 g", base: ["Grundpreis mit App: 1 kg = 3,27"] },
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
