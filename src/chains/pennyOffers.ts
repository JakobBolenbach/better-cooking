// Penny, the offers page (issue #238, ADR 0012): GET /angebote/<YYYY-WW>/<sellingRegion> is rendered on the server and holds one
// schema.org JSON-LD block per offer category (`OfferCatalog` with `ListItem`s of `Product` and `Offer`): name, description (pack and
// unit price: "je 90 g (1 kg = 16.56)"), price, validFrom, validThrough and the mark "Nur mit App" in the offer's description. For an
// app-only offer the JSON-LD price is the app price. The `<section id="ab-montag--obst-und-gemuese" data-category-type="food"
// data-category-name="obst-und-gemuese">` tags tell food from non-food and name the category for the REST call (pennyRest.ts).
// Facts only: images, image addresses, links and every other field are dropped. Pure. Tests: tests/chains/penny.test.ts.

import { asRecord, cleanText, isoDay, ldJsonBlocks, MAX_SIZE_TEXT, MAX_TITLE, plausiblePrice } from "./common";
import { priceText, readDescription, withoutSoftHyphens } from "./pennyText";
import type { FetchedProduct } from "./types";

/** More products than this in one page are not read (the real page has about 360). */
const MAX_PRODUCTS = 2000;
const MAX_CATALOGS = 200;
/** A category name goes into an address of the REST call: only these characters. */
export const CATEGORY = /^[a-z0-9][a-z0-9-]{0,59}$/;
const SLUG = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,99}$/;

interface Section {
  name: string;
  /** "food" or "nonfood"; undefined if the page does not say. */
  type?: string;
}

/** The sections of the page by id, read from the opening tags only (one bounded pattern per tag, no pattern over the whole page). */
function sectionsOf(html: string): Map<string, Section> {
  const out = new Map<string, Section>();
  for (const m of html.matchAll(/<section\b[^>]{0,800}>/gi)) {
    const attr = (name: string): string | undefined => new RegExp(`\\b${name}="([^"]{0,120})"`, "i").exec(m[0])?.[1];
    const id = attr("id");
    const name = attr("data-category-name");
    if (id && name && !out.has(id)) out.set(id, { name, type: attr("data-category-type") });
    if (out.size >= MAX_CATALOGS) break;
  }
  return out;
}

/** An offer of the page; `row.price` is 0 for an app-only offer until the REST call gives the price without the app. */
export interface PennyOffer {
  row: FetchedProduct;
  /** The page marks the offer "Nur mit App": its JSON-LD price is the app price. */
  appOnly: boolean;
  /** The category of the page's section (`data-category-name`), valid for an address, or "" if unknown. */
  category: string;
  /** `<category>/<slug>`: how a REST tile finds its offer. */
  key: string;
}

export interface ParsedPennyPage {
  offers: PennyOffer[];
  /** Products seen in the page (before dropping non-food and implausible ones). */
  seen: number;
  /** Food products whose price is not plausible. */
  implausible: number;
  /** The week the page names for itself (`data-current-week`), if any. */
  pageWeek?: string;
}

/** The last path segment of a product address ("https://www.penny.de/angebote/top-angebote/milka-weihnachtsmann"), if it is a slug. */
export function slugOf(address: unknown): string | undefined {
  if (typeof address !== "string") return undefined;
  const last = /\/([^/?#]+)\/?(?:[?#].*)?$/.exec(address.slice(0, 300))?.[1];
  return last && SLUG.test(last) ? last : undefined;
}

/**
 * The offers of one page (html of `/angebote/<week>/<region>`), or null when it has no offer catalogs (the page changed). Offers of
 * non-food sections are dropped (a section that is not described counts as food). `preview` marks the rows of next week's page. Ids are the
 * product slugs, unique within the page (a product listed twice keeps the first row, or gets `-<from>` when its days differ).
 */
export function parsePennyOffers(html: string, preview: boolean): ParsedPennyPage | null {
  const sections = sectionsOf(html);
  const offers: PennyOffer[] = [];
  const ids = new Set<string>();
  let seen = 0;
  let implausible = 0;
  let catalogs = 0;
  for (const block of ldJsonBlocks(html)) {
    const graph = asRecord(block)?.["@graph"];
    for (const node of Array.isArray(graph) ? graph : []) {
      const cat = asRecord(node);
      if (cat?.["@type"] !== "OfferCatalog" || ++catalogs > MAX_CATALOGS) continue;
      const sectionId = typeof cat["@id"] === "string" ? (cat["@id"].split("#")[1] ?? "") : "";
      const section = sections.get(sectionId);
      const category = section && CATEGORY.test(section.name) ? section.name : "";
      const catalogName = cleanText(cat.name, 60);
      const list = Array.isArray(cat.itemListElement) ? cat.itemListElement : [];
      for (const entry of list) {
        if (seen >= MAX_PRODUCTS) break;
        const product = asRecord(asRecord(entry)?.item);
        const offer = asRecord(product?.offers);
        if (!product || !offer) continue;
        seen++;
        if (section?.type && section.type !== "food") continue;
        const row = offerRow(product, offer, catalogName, preview);
        const slug = slugOf(product.url);
        if (!slug) continue;
        if (!row) {
          implausible++;
          continue;
        }
        const appOnly = /nur mit app/i.test(typeof offer.description === "string" ? offer.description : "");
        const id = ids.has(slug) ? `${slug}-${row.from ?? "x"}` : slug;
        if (ids.has(id)) continue;
        ids.add(id);
        const priced = appOnly ? { ...row, price: 0, appPrice: row.price } : row;
        offers.push({ row: { ...priced, id }, appOnly, category, key: `${category}/${slug}` });
      }
    }
  }
  if (!catalogs) return null;
  const pageWeek = /data-current-week="(\d{4}-\d{2})"/.exec(html)?.[1];
  return { offers, seen, implausible, ...(pageWeek ? { pageWeek } : {}) };
}

/** One offer as a row (id is set by the caller), or null for a missing name or an implausible price. */
function offerRow(
  product: Record<string, unknown>,
  offer: Record<string, unknown>,
  category: string,
  preview: boolean,
): FetchedProduct | null {
  const title = cleanText(withoutSoftHyphens(typeof product.name === "string" ? product.name : ""), MAX_TITLE);
  const price = priceText(offer.price);
  if (!title || price === undefined || plausiblePrice(price) === undefined) return null;
  const desc = readDescription(cleanText(product.description, 120));
  const sizeText = cleanText(desc.size, MAX_SIZE_TEXT);
  const from = isoDay(offer.validFrom);
  const until = isoDay(offer.validThrough);
  return {
    id: "",
    title,
    price,
    ...(sizeText ? { sizeText } : {}),
    ...(desc.unit ? { unitPriceText: desc.unit } : {}),
    ...(from ? { from } : {}),
    ...(until ? { until } : {}),
    ...(category ? { category } : {}),
    kind: "offer",
    ...(preview ? { preview: true } : {}),
  };
}
