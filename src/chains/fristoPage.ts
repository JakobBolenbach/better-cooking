// Fristo, the market page (issue #238, ADR 0012): `/angebote-maerkte/marktfinder/marktdetail/<slug>/` is plain server-rendered HTML. Its sections
// start with an `<h2>`: "Auf Dauer günstig" (the permanent prices of the market, the regular rows) and the "Highlights" ("Wein-Highlight",
// "Spirituosen-Highlight": offers with a validity in the text under the name). A section's products are `<div class="product ...">` boxes with
// `<h3>` (brand), `<h4>` (name), `.product-text` and `.product-price`. A section is read until the next `<h2>` or the end of `<main>`, so
// products elsewhere on the page (a job ad has an `<h3>` too) never count. Facts only: the images and everything else are dropped. A highlight
// without a validity is not an offer and is left out, but it is counted (`highlightBoxes`): boxes and not one validity means the page changed. Pure; the page is untrusted. Tests: tests/chains/fristo.test.ts.

import type { FetchedProduct } from "./types";
import { text } from "./common";
import { boxPrice, boxText, names } from "./fristoText";

/** More boxes than this in one section are not read (a market shows about 20). */
const MAX_BOXES = 120;
/** A box is read up to this many characters (a real one has about 1,000), so a pattern inside it never runs far. */
const MAX_BOX = 6000;

/**
 * The page without the blocks that open with `open` and end with `close`: one forward scan, each block skipped from its opener to its
 * closer, so a page made of openers alone (no pattern backtracks over the page) costs one pass. An opener without a closer drops the rest,
 * as a browser reads it.
 */
function without(html: string, open: RegExp, close: RegExp): string {
  const parts: string[] = [];
  let at = 0;
  open.lastIndex = 0;
  for (let m = open.exec(html); m; m = open.exec(html)) {
    parts.push(html.slice(at, m.index), " ");
    close.lastIndex = m.index + m[0].length;
    const end = close.exec(html);
    if (!end) return parts.join("");
    at = end.index + end[0].length;
    open.lastIndex = at;
  }
  parts.push(html.slice(at));
  return parts.join("");
}

/** Scripts and comments hold text that looks like markup but is not on the page. */
const plainPage = (html: string): string => without(without(html, /<script\b/gi, /<\/script\s*>/gi), /<!--/g, /-->/g);

export interface ParsedMarketPage {
  /** "Auf Dauer günstig": regular rows, ids unique. */
  permanent: FetchedProduct[];
  /** The highlights with a validity, as offers, ids unique. */
  highlights: FetchedProduct[];
  /** Highlight boxes with a name and a price, with or without a readable validity (all validity-less: the date format changed). */
  highlightBoxes: number;
  /** The page has the "Auf Dauer günstig" section (with or without readable products). */
  hasPermanent: boolean;
  /** Boxes seen and boxes whose price is not plausible (more than 10 % of them means the page changed). */
  seen: number;
  implausible: number;
}

/** A stable id from the words of a product: `p-silberquelle-naturell-6x-1-0-l`. */
function idOf(prefix: string, parts: (string | undefined)[], taken: Set<string>): string {
  const base = `${prefix}-${parts
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)}`;
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
}

const first = (re: RegExp, s: string): string => re.exec(s)?.[1] ?? "";

interface Section {
  heading: string;
  body: string;
}

/** The sections of the page that start with an `<h2>`, each up to the next `<h2>` or the end of `<main>`. */
function sections(html: string): Section[] {
  const end = html.indexOf("</main>");
  const page = end >= 0 ? html.slice(0, end) : html;
  const heads = [...page.matchAll(/<h2\b[^<>]{0,400}>([^<]{0,300})<\/h2>/gi)];
  return heads.map((h, i) => ({
    heading: text(h[1], 80),
    body: page.slice((h.index ?? 0) + h[0].length, heads[i + 1]?.index ?? page.length),
  }));
}

const BOX = /<div class="product(?=[\s"])[^<>]{0,400}>/g;

/** The boxes of a section: [h3, h4, line under the name, price text] each. */
function boxes(body: string): { h3: string; h4: string; line: string; price: string }[] {
  const starts = [...body.matchAll(BOX)].slice(0, MAX_BOXES);
  return starts.map((m, i) => {
    const from = (m.index ?? 0) + m[0].length;
    const block = body.slice(from, Math.min(starts[i + 1]?.index ?? body.length, from + MAX_BOX));
    return {
      h3: first(/<h3\b[^<>]{0,200}>([\s\S]{0,400}?)<\/h3>/i, block),
      h4: first(/<h4\b[^<>]{0,200}>([\s\S]{0,400}?)<\/h4>/i, block),
      line: first(/class="product-text"[^<>]{0,200}>\s*<p>([\s\S]{0,400}?)<\/p>/i, block),
      price: first(/class="product-price"[^<>]{0,200}>([\s\S]{0,100}?)<\/div>/i, block),
    };
  });
}

/** The permanent prices and the highlights of a market page; the structure test is `hasPermanent` and the counts. */
export function parseMarketPage(html: string): ParsedMarketPage {
  const out: ParsedMarketPage = {
    permanent: [],
    highlights: [],
    hasPermanent: false,
    highlightBoxes: 0,
    seen: 0,
    implausible: 0,
  };
  const taken = new Set<string>();
  for (const { heading, body } of sections(plainPage(html))) {
    const permanent = /^auf dauer g(?:ü|ue)nstig$/i.test(heading);
    if (!permanent && !/highlight$/i.test(heading)) continue;
    if (permanent) out.hasPermanent = true;
    for (const box of boxes(body)) {
      out.seen++;
      const line = boxText(text(box.line, 300));
      const named = names(box.h3, box.h4);
      const price = boxPrice(box.price);
      if (!named) continue;
      if (price === undefined) {
        out.implausible++;
        continue;
      }
      if (!permanent) out.highlightBoxes++;
      if (!permanent && !(line.from && line.until)) continue;
      const row: FetchedProduct = {
        id: idOf(permanent ? "p" : "h", [named.brand, named.title, line.sizeText], taken),
        title: named.title,
        ...(named.brand ? { brand: named.brand } : {}),
        price,
        ...(line.sizeText ? { sizeText: line.sizeText } : {}),
        ...(line.unitPriceText ? { unitPriceText: line.unitPriceText } : {}),
        ...(line.deposit !== undefined ? { deposit: line.deposit } : {}),
        ...(permanent ? {} : { from: line.from, until: line.until }),
        kind: permanent ? "regular" : "offer",
      };
      (permanent ? out.permanent : out.highlights).push(row);
    }
  }
  return out;
}
