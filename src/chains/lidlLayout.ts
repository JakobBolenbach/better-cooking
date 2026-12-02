// Lidl, the flyer's text layer (issue #238, ADR 0012 "fetched prices"): pairs the price tokens of a PDF page with the name block, the pack line and
// the unit price that belong to them. The flyer is laid out in tiles; the price is a big token (40 pt or more; the 20 pt prices of variants are no tokens), and its tile's text is left aligned
// in a column. Two layouts occur: `side` (the price stands to the right of the tile's text and on the baseline of the text's last line) and
// `below` (the price stands under the text block in the same column). From the price the pairing finds that last line, then walks upwards
// line by line (a gap over 14 pt ends the block, and so does the baseline of another price token in the same column), so a tile never takes the
// name of its neighbour: a first prototype took, for a price, the topmost name in a box above it and gave a wine the price of the next tile.
// "Mit Lidl Plus" prices are app prices; "UVP" prices, "-15 %" badges and earlier prices (small print) are not tokens and never pair. Pure.
// What is kept is decided in lidlRows.ts (unit-price cross-check, strict layout rule). Tests: tests/chains/lidlLayout.test.ts.

import type { TextItem } from "./types";

/** A price token is at least this tall (the real flyer uses 40 and 60 pt; earlier prices and UVP are 9 pt, the prices of variants 14 to 20 pt). */
export const PRICE_MIN_HEIGHT = 30;
/** Name lines are 9.5 to 13.5 pt (10 pt in the flyer); origin, pack and unit lines are 8 pt. */
const NAME_MIN = 9.5;
const NAME_MAX = 13.5;
const SAME_LINE = 2.5;
const SIDE_REACH = 120;
const BELOW_SPREAD = 25;
const LINE_GAP = 14;
const UP_REACH = 130;
const COLUMN_LEFT = 3;
const COLUMN_RIGHT = 16;
const COLUMN_BAND = 70;
const APP_LABEL_REACH = 90;
const MAX_NAME_LINES = 8;
/** A page with more text items than this is not paired (a real tile page has 100 to 400): the pairing is quadratic per page. */
export const MAX_PAGE_ITEMS = 3000;

const PRICE = /^(\d{1,3}[.,]\d{2}|[–-]?[.,]\d{2}|\d{1,3}[.,][–-])\*?$/;
const BADGE = /^[–-]\s?\d{1,2}\s?%$/;
const NOISE = /^(UVP|Aktion|Mit Lidl Plus|Lidl Plus)\b/i;
const APP_LABEL = /^Mit Lidl Plus/i;
const NORMAL = /^Normalpreis\b/i;
const ORIGIN = /^(Ursprung|Klasse)\b/i;
const PACK = /\bJe\s+([^;]+)/i;
const UNIT =
  /(?:^|[\s;])(?:(1)\s*)?(kg|l)\s*=\s*(\d+[.,]\d{2})(?!\d)|(?:^|[\s;])100\s*(g|ml)\s*=\s*(\d+[.,]\d{2})(?!\d)/i;
const VALID = /\bAb\s+\p{L}{2}\.?\s*(\d{1,2})\.(\d{1,2})\.?\s+bis\s+\p{L}{2}\.?\s*(\d{1,2})\.(\d{1,2})\./u;

/** The euros of a price token ("1.89*", "–.99", "2.–"), or undefined when the text is no price. */
export function priceOf(text: string): number | undefined {
  const t = text.trim();
  if (!PRICE.test(t)) return undefined;
  const body = t.replace("*", "").replace("–", "-");
  const m = /^(\d{1,3})?[.,](\d{2}|-)$/.exec(body.replace(/^-/, ""));
  if (!m) return undefined;
  const value = Number(`${m[1] ?? "0"}.${m[2] === "-" ? "00" : m[2]}`);
  return value > 0 ? value : undefined;
}

export interface Validity {
  fromMonth: number;
  fromDay: number;
  untilMonth: number;
  untilDay: number;
}

/** The unit price per kg or litre as the flyer prints it ("1 kg = 3.78", "100 g = 0.99" is 9.90 per kg). */
export interface UnitPrice {
  per: "kg" | "l";
  value: number;
}

export interface PairedRow {
  page: number;
  name: string;
  price?: number;
  appPrice?: number;
  /** The pack line as printed ("Je 500 g"). */
  pack?: string;
  /** The unit price printed for `price`, and the one printed for `appPrice` (the same one when the tile has only one). */
  unit?: UnitPrice;
  appUnit?: UnitPrice;
  layout: "side" | "below";
  /** The block names an origin or a class ("Ursprung: Spanien", "Klasse I"): fresh produce. */
  origin: boolean;
  validity?: Validity;
}

/** Why a price token or tile did not become a row. */
export type DropReason = "noText" | "ambiguous" | "unclear" | "crowded";

export interface PageResult {
  rows: PairedRow[];
  dropped: Record<DropReason, number>;
}

const visible = (i: TextItem): boolean => i.str.trim() !== "" && i.height >= 5;

const isNoise = (s: string): boolean => BADGE.test(s) || NOISE.test(s) || /^\d{1,2}$/.test(s);
const isSmallPrice = (i: TextItem): boolean => i.height < PRICE_MIN_HEIGHT && priceOf(i.str) !== undefined;

/** The unit price of a line, per kg or litre. */
export function unitOf(line: string): UnitPrice | undefined {
  const m = UNIT.exec(line);
  if (!m) return undefined;
  const raw = m[3] ?? m[5];
  const value = Number(raw.replace(",", "."));
  if (!Number.isFinite(value) || value <= 0) return undefined;
  const per = (m[2] ?? (m[4].toLowerCase() === "g" ? "kg" : "l")).toLowerCase() as "kg" | "l";
  return { per, value: m[4] ? Math.round(value * 1000) / 100 : value };
}

/** The validity of a page header ("Ab Mo. 30.11. bis Sa. 5.12."), or undefined. */
export function validityOf(text: string): Validity | undefined {
  const m = VALID.exec(text);
  if (!m) return undefined;
  const [fromDay, fromMonth, untilDay, untilMonth] = m.slice(1, 5).map(Number);
  return fromMonth >= 1 && fromMonth <= 12 && untilMonth >= 1 && untilMonth <= 12
    ? { fromMonth, fromDay, untilMonth, untilDay }
    : undefined;
}

interface Claim {
  token: TextItem;
  anchor: TextItem;
  layout: "side" | "below";
  app: boolean;
  block: TextItem[];
}

/** The tile text a price token belongs to: the last line (beside or above it) and the lines above it up to a gap or another price. */
function claimOf(token: TextItem, texts: TextItem[], tokens: TextItem[], labels: TextItem[]): Claim | undefined {
  const anchors = texts.filter((i) => !isSmallPrice(i));
  const side = anchors
    .filter((i) => Math.abs(i.y - token.y) <= SAME_LINE && i.x < token.x - 3 && token.x - i.x <= SIDE_REACH)
    .sort((a, b) => b.x - a.x)[0];
  const below = side
    ? undefined
    : anchors
        .filter((i) => i.y < token.y - 3 && token.y - i.y <= UP_REACH && Math.abs(i.x - token.x) <= BELOW_SPREAD)
        .sort((a, b) => b.y - a.y)[0];
  const anchor = side ?? below;
  if (!anchor) return undefined;
  const ceiling = Math.max(
    -Infinity,
    ...tokens
      .filter((t) => t !== token && t.y < token.y - SAME_LINE && Math.abs(t.x - token.x) <= COLUMN_BAND)
      .map((t) => t.y),
  );
  const column = texts
    .filter((i) => i.x >= anchor.x - COLUMN_LEFT && i.x <= anchor.x + COLUMN_RIGHT)
    .filter((i) => i.y <= anchor.y + SAME_LINE && anchor.y - i.y <= UP_REACH && i.y > ceiling + SAME_LINE)
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const block: TextItem[] = [];
  let prev = anchor.y;
  for (const line of column) {
    if (prev - line.y > LINE_GAP) break;
    block.push(line);
    prev = Math.min(prev, line.y);
  }
  const app = labels.some(
    (l) => Math.abs(l.x - token.x) <= 45 && l.y < token.y - 3 && token.y - l.y <= APP_LABEL_REACH,
  );
  return { token, anchor, layout: side ? "side" : "below", app, block: block.reverse() };
}

/** Small words that can stand alone on a line of a name: such a line is a part of its own, not the rest of a word. */
const SMALL_WORDS = new Set(
  "mit und in im aus von vom für ohne oder auf an zu zum zur je nach bei am der die das den dem ein eine nur ca".split(
    " ",
  ),
);

/**
 * The name from its lines. A line that ends with "-" is a broken word: the next line follows without a space and the hyphen stays ("Hähnchen-" +
 * "Brustfilets" is "Hähnchen-Brustfilets"). A next line that is one word in lower case is the rest of a broken compound ("Ziegen" + "frischkäse" is
 * "Ziegenfrischkäse"), unless it is a small word ("mit"); a lower case line of several words ("ganze Bohnen") stays a part of its own.
 */
export const joinName = (lines: string[]): string =>
  lines
    .reduce((out, l) => {
      if (!out) return l;
      const rest = /^\p{Ll}+$/u.test(l) && !SMALL_WORDS.has(l) && /\p{L}$/u.test(out);
      return out.endsWith("-") || rest ? out + l : `${out} ${l}`;
    }, "")
    .trim();

interface Described {
  name: string;
  lines: number;
  pack?: string;
  unit?: UnitPrice;
  /** A tile with a "Normalpreis:" line: the printed normal price, and its unit price. */
  normal?: { price: number; unit?: UnitPrice };
  origin: boolean;
}

/** The name, pack, unit price(s) and origin flag of a block's lines (top to bottom). A "Normalpreis: 0.85" part splits the unit prices. */
function describe(block: TextItem[]): Described {
  const nameLines = block.filter(
    (i) =>
      i.height >= NAME_MIN &&
      i.height <= NAME_MAX &&
      !isNoise(i.str.trim()) &&
      !isSmallPrice(i) &&
      !PACK.test(i.str) &&
      !ORIGIN.test(i.str.trim()) &&
      !NORMAL.test(i.str.trim()) &&
      !UNIT.test(i.str),
  );
  const mark = block.findIndex((i) => NORMAL.test(i.str.trim()));
  const head = mark < 0 ? block : block.slice(0, mark);
  const tail = mark < 0 ? [] : block.slice(mark + 1);
  const pack = head.map((i) => PACK.exec(i.str)?.[1].trim()).find((p) => !!p);
  const unit = head.map((i) => unitOf(i.str)).find((u) => !!u);
  const small = tail.find(isSmallPrice);
  const normalUnit = tail.map((i) => unitOf(i.str)).find((u) => !!u);
  const normal = small ? priceOf(small.str) : undefined;
  return {
    name: joinName(nameLines.map((i) => i.str.trim())),
    lines: nameLines.length,
    ...(pack ? { pack: `Je ${pack}` } : {}),
    ...(unit ? { unit } : {}),
    ...(normal !== undefined ? { normal: { price: normal, ...(normalUnit ? { unit: normalUnit } : {}) } } : {}),
    origin: block.some((i) => ORIGIN.test(i.str.trim())),
  };
}

/** The nearest page validity above a block's top line, else the first on the page. */
function validityFor(page: TextItem[], top: number): Validity | undefined {
  const found = page
    .map((i) => ({ y: i.y, v: validityOf(i.str) }))
    .filter((x): x is { y: number; v: Validity } => !!x.v)
    .sort((a, b) => a.y - b.y);
  return (found.filter((f) => f.y <= top + 4).pop() ?? found[0])?.v;
}

/** The row of the tokens that claim one block, or why there is none. */
function rowOf(claims: Claim[], page: TextItem[]): PairedRow | DropReason {
  const plain = claims.filter((c) => !c.app);
  const app = claims.filter((c) => c.app);
  if (plain.length > 1 || app.length > 1) return "ambiguous";
  const d = describe(claims[0].block);
  if (!d.name || d.lines > MAX_NAME_LINES || !/\p{L}{3}/u.test(d.name)) return "unclear";
  // The big price of a tile with a printed "Normalpreis" is the Lidl Plus price; without the label the tile is unclear.
  if (d.normal && !app.length) return "unclear";
  const bigPrice = priceOf(claims[0].token.str);
  const appPrice = d.normal ? bigPrice : app[0] && priceOf(app[0].token.str);
  const price = d.normal ? d.normal.price : plain[0] && priceOf(plain[0].token.str);
  const unit = d.normal ? d.normal.unit : d.unit;
  const validity = validityFor(page, claims[0].block[0].y);
  return {
    page: claims[0].token.page,
    name: d.name,
    ...(price !== undefined ? { price } : {}),
    ...(appPrice !== undefined ? { appPrice } : {}),
    ...(d.pack ? { pack: d.pack } : {}),
    ...(unit ? { unit } : {}),
    ...(d.unit ? { appUnit: d.unit } : {}),
    layout: claims[0].layout,
    origin: d.origin,
    ...(validity ? { validity } : {}),
  };
}

/** Pairs the price tokens of one page's text items (all items must be of the same page). */
export function pairPage(items: TextItem[]): PageResult {
  if (items.length > MAX_PAGE_ITEMS) {
    const crowded = items.filter((i) => i.height >= PRICE_MIN_HEIGHT && priceOf(i.str) !== undefined).length;
    return { rows: [], dropped: { noText: 0, ambiguous: 0, unclear: 0, crowded: Math.max(1, crowded) } };
  }
  const all = items.filter(visible);
  const tokens = all.filter((i) => i.height >= PRICE_MIN_HEIGHT && priceOf(i.str) !== undefined);
  const tokenSet = new Set(tokens);
  const texts = all.filter((i) => !tokenSet.has(i) && !isNoise(i.str.trim()));
  const labels = all.filter((i) => APP_LABEL.test(i.str.trim()));
  const dropped: Record<DropReason, number> = { noText: 0, ambiguous: 0, unclear: 0, crowded: 0 };
  const byAnchor = new Map<TextItem, Claim[]>();
  for (const token of tokens) {
    const claim = claimOf(token, texts, tokens, labels);
    if (!claim || !claim.block.length) dropped.noText++;
    else byAnchor.set(claim.anchor, [...(byAnchor.get(claim.anchor) ?? []), claim]);
  }
  const rows: PairedRow[] = [];
  for (const claims of byAnchor.values()) {
    const row = rowOf(claims, all);
    if (typeof row === "string") dropped[row]++;
    else rows.push(row);
  }
  return { rows, dropped };
}
