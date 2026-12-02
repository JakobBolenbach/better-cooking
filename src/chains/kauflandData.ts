// What the Kaufland store site (filiale.kaufland.de, never www.kaufland.de) shows, issue #238: the host, the state of the offers page
// (`window.SSR['<id>'] = {component, props}` in a script block), the store's offer list (`.kloffers`), and how its text and prices are
// written. Pure, no Obsidian, no network. Used by kaufland.ts (offers) and kauflandMarkets.ts (stores). Tests: tests/chains/kaufland.test.ts.

import { entities } from "../htmlText";
import { scriptBlocks } from "../scriptBlocks";
import { parseJson } from "../socialText";
import { asRecord, cleanText, isoDay, plausiblePrice, unitPriceText } from "./common";

export const HOST = "filiale.kaufland.de";
export const ORIGIN = `https://${HOST}`;

/** The store ids the site uses ("DE1430"). */
export const STORE_ID = /^DE\d{3,5}$/;

/** A text from the page as one plain line: entities decoded first (the site writes `&#x2028;`), then tags and control characters removed. */
export const pageText = (value: unknown, max: number): string =>
  typeof value === "string" ? cleanText(entities(value), max) : "";

/** The end (index of the closing brace) of the JSON object that starts at `start`, or -1. One linear scan that knows strings and escapes. */
function objectEnd(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (inString) {
      if (c === 92) i++;
      else if (c === 34) inString = false;
    } else if (c === 34) inString = true;
    else if (c === 123) depth++;
    else if (c === 125 && --depth === 0) return i;
  }
  return -1;
}

/** Assignments of one script block that are tried (the real page has a few). */
const MAX_ASSIGNMENTS = 20;
/** Assignments of one block that may fail to close before the block is given up. */
const MAX_UNCLOSED = 3;

/** The `props` of the page's server-side state for a component (`window.SSR['<id>'] = {"component":"OfferTemplate","props":{...}}`), or undefined. */
export function ssrProps(html: string, component: string): Record<string, unknown> | undefined {
  for (const { body } of scriptBlocks(html)) {
    if (!body.includes("window.SSR[")) continue;
    const assign = /window\.SSR\[\s*(['"])[\w-]{1,80}\1\s*\]\s*=\s*/g;
    let tries = 0;
    let unclosed = 0;
    for (let m = assign.exec(body); m; m = assign.exec(body)) {
      const start = m.index + m[0].length;
      if (body[start] !== "{") continue;
      // An object that never closes is scanned to the end of the block (a string in a script can hold `window.SSR[..] = {`): after a few such
      // failures the block is given up, so a hostile block costs a few linear scans, not one per repeat.
      if (++tries > MAX_ASSIGNMENTS) break;
      const end = objectEnd(body, start);
      if (end < 0 && ++unclosed >= MAX_UNCLOSED) break;
      if (end < 0) continue;
      const state = asRecord(parseJson(body.slice(start, end + 1)));
      if (state?.component === component) return asRecord(state.props);
      assign.lastIndex = end + 1;
    }
  }
  return undefined;
}

/** An article number as the site writes it ("01134564"). */
export const ARTICLE = /^\d{3,12}$/;

const MAX_STORE_OFFERS = 6000;

/** One entry of a store's offer list: the article and the period it is offered in. */
export interface StoreOffer {
  from: string;
  until: string;
}

/**
 * A store's offer list (`/.kloffers.storeName=<id>.json`, `[{klNr, dateFrom, dateTo}]`) as article number to its periods (an article can
 * be listed for this week and for the next); undefined if it is not that list. An entry without real days gets empty periods and so only
 * counts as "the store has the article".
 */
export function storeOfferList(json: string): Map<string, StoreOffer[]> | undefined {
  const list = parseJson(json);
  if (!Array.isArray(list)) return undefined;
  const out = new Map<string, StoreOffer[]>();
  for (const e of list.slice(0, MAX_STORE_OFFERS)) {
    const rec = asRecord(e);
    const nr = rec?.klNr;
    if (typeof nr !== "string" || !ARTICLE.test(nr)) continue;
    const periods = out.get(nr) ?? [];
    periods.push({ from: isoDay(rec?.dateFrom) ?? "", until: isoDay(rec?.dateTo) ?? "" });
    out.set(nr, periods);
  }
  return out;
}

/** Whether a store lists the article for the period of a page row: the same first day or the same last day (a store with the article only next week does not). */
export function storeHas(
  list: Map<string, StoreOffer[]>,
  klNr: string,
  from: string | undefined,
  until: string | undefined,
): boolean {
  const periods = list.get(klNr);
  if (!periods) return false;
  return periods.some((p) => (!p.from && !p.until) || (!!from && p.from === from) || (!!until && p.until === until));
}

/** A price the page writes as text ("2.49", "0.29*"): euros, plausible, else undefined. "UVP 25.00" is a manufacturer's price and never read. */
export function moneyText(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined;
  const m = /^(\d{1,4}(?:\.\d{1,2})?)\*?$/.exec(value.trim());
  return m ? plausiblePrice(Number(m[1])) : undefined;
}

/** "(1 kg = 1.66)" as "1,66 EUR/kg" (also "Abtropfgewicht 200 g (1 kg = 3.73)"); ranges, "pro Anwendung" and other bases give undefined. */
export function basePriceText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const m = /\(\s*1\s*(kg|l)\s*=\s*(\d{1,4}(?:\.\d{1,2})?)\s*\)/.exec(value);
  const price = m ? plausiblePrice(Number(m[2])) : undefined;
  return m && price !== undefined ? unitPriceText(price, m[1]) : undefined;
}

/**
 * The pack as the page writes it: "je 1,5-kg-Netz" stays, "*Mit Kaufland Card je 500-g-Packg." loses the card prefix. `packAmount` reads
 * "je" (a pack, or "je 100 g" as a price per 100 g). A bare "je" says nothing and gives "".
 */
export function sizeFrom(unit: unknown, max: number): string {
  const text = pageText(unit, 80)
    .replace(/^\*?\s*mit kaufland card\s+/i, "")
    .trim();
  return /^je$/i.test(text) ? "" : text.slice(0, max).trim();
}

/** Offer categories (their `name`, "09_Drogerie__Tiernahrung") whose products are not food. A name that is not known counts as food. */
const NON_FOOD_CATEGORY =
  /drogerie|elektro|heim__haus|bekleidung|weihnachtsbaum|spielwaren|lizenz|gesundheit|parkside|heimtextilien/i;

/** Products that sit only in mixed categories (regional, card or "Frische" offers) but are not food: care and cleaning products, pet food, plants. */
const NON_FOOD_TITLE =
  /shampoo|duschgel|spülung|toilettenpapier|taschentücher|waschmittel|weichspüler|geschirrspül|spülmaschinen|windeln|geschenkset|reiniger|haarlack|deo\b|zahnpasta|zahnbürste|rasier|batterie|glühbirne|kerze|weihnachtsbaum|hundesnack|katzen|wäscheparfüm|übertopf|bromelie|hyazinthe|kalanchoe|orchidee|weihnachtsstern|zauberstern|zypresse|alpenveilchen|amaryllis|primel|christrose/i;

export const isNonFoodCategory = (name: string): boolean => NON_FOOD_CATEGORY.test(name);
export const isNonFoodTitle = (title: string): boolean => NON_FOOD_TITLE.test(title);

/**
 * The preview ("Nächste Woche") has no aisles, so non-food (a beanie, a waffle iron) is told apart by its pack: food is sold by weight, volume
 * or piece ("je 500-g-Packg.", "je 0,7-l-Fl.", "je 100 g", "je Stück"); "je", "je Paar", "je 3-St.-Packg." (underwear, glasses) and the like are not.
 */
export const FOOD_PACK = /(?:\d|\b)[\s-]*(?:kg|g|ml|l|cl)(?:\b|-)|\bstück\b/i;
