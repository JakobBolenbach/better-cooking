// Penny, the offers page (issue #238, ADR 0012): GET /angebote/<YYYY-WW>/<sellingRegion> is rendered on the server and holds one
// schema.org JSON-LD block per offer category (`OfferCatalog` with `ListItem`s of `Product` and `Offer`): name, description (pack and
// unit price: "je 90 g (1 kg = 16.56)"), price, validFrom, validThrough and the mark "Nur mit App" in the offer's description. For an
// app-only offer the JSON-LD price is the app price. The `<section id="ab-montag--obst-und-gemuese" data-category-type="food"
// data-category-name="obst-und-gemuese">` tags name the category for the REST call (pennyRest.ts) and say "nonfood" for some non-food sections (not for all, see `nonFoodSection`).
// Facts only: images, image addresses, links and every other field are dropped. Pure. Tests: tests/chains/penny.test.ts.

import {
  asRecord,
  cleanText,
  isNonFoodBlock,
  isoDay,
  ldJsonBlocks,
  MAX_SIZE_TEXT,
  MAX_TITLE,
  plausiblePrice,
} from "./common";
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
  /** The page's tag (`data-category-type`): "food", "nonfood", or "false" (the page does not say). Only an explicit "nonfood" counts. */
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

/** Products that are no food although a food section lists them (the page's top section has Christmas trees). Names only, kept short. */
const NON_FOOD_PRODUCT = /nordmann|weihnachtsbaum|christbaum|tannenbaum/i;

/** Only an explicit "nonfood" tag counts; "false" and a missing tag mean unknown. The section's name decides where the tag is wrong. */
const nonFoodSection = (section: Section | undefined, catalogName: string): boolean =>
  /^non-?food$/i.test(section?.type ?? "") || isNonFoodBlock(section?.name ?? "") || isNonFoodBlock(catalogName);

/** An offer of the page; an app-only offer has `row.appPrice` and no `row.price` until the REST call gives the price without the app. */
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
  /** Offer catalogs of the page, and how many of them have a described section (`id`, `data-category-name`): none means the page changed. */
  catalogs: number;
  matched: number;
  /** Food products whose price is not plausible. */
  implausible: number;
  /** The week the page names for itself (`data-current-week`), if any. */
  pageWeek?: string;
  /** The address the page names for itself (the canonical link, else the page's own `url` in the JSON-LD): week and region. */
  address?: { week: string; region: string };
}

const OWN_ADDRESS = /https:\/\/www\.penny\.de\/angebote\/(\d{4}-\d{2})\/([A-Za-z0-9-]{1,40})(?=["'?#/])/;
const OWN_URL = /"url":\s*"https:\/\/www\.penny\.de\/angebote\/(\d{4}-\d{2})\/([A-Za-z0-9-]{1,40})"/;

/** Week and region the page says it is for: the canonical link (bounded tag pattern), else the page's own `"url"` in the JSON-LD. */
function pageAddress(html: string): { week: string; region: string } | undefined {
  const link = [...html.matchAll(/<link\b[^>]{0,400}>/gi)].map((m) => m[0]).find((t) => /rel="canonical"/i.test(t));
  const m = (link ? OWN_ADDRESS.exec(link) : null) ?? OWN_URL.exec(html);
  return m ? { week: m[1], region: m[2] } : undefined;
}

/** The last path segment of a product address ("https://www.penny.de/angebote/top-angebote/milka-weihnachtsmann"), if it is a slug. */
export function slugOf(address: unknown): string | undefined {
  if (typeof address !== "string") return undefined;
  const last = /\/([^/?#]+)\/?(?:[?#].*)?$/.exec(address.slice(0, 300))?.[1];
  return last && SLUG.test(last) ? last : undefined;
}

/**
 * The offers of one page (html of `/angebote/<week>/<region>`), or null when it has no offer catalogs (the page changed). Offers of
 * non-food sections are dropped: an explicit "nonfood" tag, or a category name that is no food (`isNonFoodBlock`); the page's tag "food" is not trusted (it sits on drugstore and plants) and "false" (a section of Friday offers) counts as food. `preview` marks the rows of next week's page. Ids are the
 * product slugs, unique within the page (a product listed twice keeps the first row, or gets `-<from>` when its days differ).
 */
export function parsePennyOffers(html: string, preview: boolean): ParsedPennyPage | null {
  const sections = sectionsOf(html);
  const offers: PennyOffer[] = [];
  const ids = new Set<string>();
  const days = new Map<string, string>();
  let seen = 0;
  let implausible = 0;
  let catalogs = 0;
  let matched = 0;
  for (const block of ldJsonBlocks(html)) {
    const graph = asRecord(block)?.["@graph"];
    for (const node of Array.isArray(graph) ? graph : []) {
      const cat = asRecord(node);
      if (cat?.["@type"] !== "OfferCatalog" || ++catalogs > MAX_CATALOGS) continue;
      const sectionId = typeof cat["@id"] === "string" ? (cat["@id"].split("#")[1] ?? "") : "";
      const section = sections.get(sectionId);
      if (section) matched++;
      const category = section && CATEGORY.test(section.name) ? section.name : "";
      const catalogName = cleanText(cat.name, 60);
      const list = Array.isArray(cat.itemListElement) ? cat.itemListElement : [];
      for (const entry of list) {
        if (seen >= MAX_PRODUCTS) break;
        const product = asRecord(asRecord(entry)?.item);
        const offer = asRecord(product?.offers);
        if (!product || !offer) continue;
        seen++;
        if (
          nonFoodSection(section, catalogName) ||
          NON_FOOD_PRODUCT.test(typeof product.name === "string" ? product.name : "")
        )
          continue;
        const row = offerRow(product, offer, catalogName, preview);
        const slug = slugOf(product.url);
        if (!slug) continue;
        if (!row) {
          implausible++;
          continue;
        }
        const appOnly = /nur mit app/i.test(typeof offer.description === "string" ? offer.description : "");
        // A product listed twice: the same days make it a repeat (dropped); other days make it a second offer (`-<from>`).
        const span = `${row.from ?? ""}/${row.until ?? ""}`;
        if (days.get(slug) === span) continue;
        const id = ids.has(slug) ? `${slug}-${row.from ?? "x"}` : slug;
        if (ids.has(id)) continue;
        ids.add(id);
        days.set(slug, days.get(slug) ?? span);
        offers.push({
          row: { ...(appOnly ? appPriced(row) : row), id },
          appOnly,
          category,
          key: `${category}/${slug}`,
        });
      }
    }
  }
  if (!catalogs) return null;
  const pageWeek = /data-current-week="(\d{4}-\d{2})"/.exec(html)?.[1];
  const address = pageAddress(html);
  return {
    offers,
    seen,
    implausible,
    catalogs,
    matched,
    ...(pageWeek ? { pageWeek } : {}),
    ...(address ? { address } : {}),
  };
}

/**
 * An app-only offer: the page's price is the app price, the price without the app is unknown (no `price`, never 0). The page's unit
 * price belongs to the app price, so it is dropped: `unitPriceText` always refers to `price` (pennyRest.ts sets it from the tile).
 */
function appPriced(row: FetchedProduct): FetchedProduct {
  const out: FetchedProduct = { ...row, appPrice: row.price };
  delete out.price;
  delete out.unitPriceText;
  return out;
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
