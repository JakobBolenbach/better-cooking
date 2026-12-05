// Fristo, the texts of a product box (issue #238, ADR 0012): the price ("5,49 €"), the line under the name ("6x 1,0 l | 0,92 €/l | 2,40 € Pfand
// | Alk.: 4,9 % vol." and, for a highlight, "0,7 l | Alk.:40 % vol. | 37,27€/l (30.11.2026 - 24.12.2026)") and the name. Every piece is read with
// a strict shape; what does not fit is left out, never guessed. The deposit is the crate's or the pack's own (for the whole pack that the
// price covers) and is kept apart from the price. Pure, no Obsidian, no network. Tests: tests/chains/fristo.test.ts.

import {
  euroAmount,
  germanDay,
  MAX_BRAND,
  MAX_SIZE_TEXT,
  MAX_TITLE,
  plausibleDeposit,
  plausiblePrice,
  text,
  unitPriceText,
} from "./common";

const AMOUNT = String.raw`(\d{1,3}(?:\.\d{3})*|\d{1,4}),(\d{2})`;
const number = (whole: string, cents: string): number => Number(`${whole.replace(/\./g, "")}.${cents}`);

/** "5,49 €" as euros; undefined for anything else (a price range, a word, no euro sign, a dot as decimal point: Fristo writes commas, never guessed). The plausibility check is the caller's. */
export const euroText = (value: string): number | undefined => euroAmount(value, true, false);

export interface BoxText {
  sizeText?: string;
  unitPriceText?: string;
  /** Euros for the whole pack. */
  deposit?: number;
  from?: string;
  until?: string;
}

const VALIDITY = /\(\s*(\d{2}\.\d{2}\.\d{4})\s*[-–]\s*(\d{2}\.\d{2}\.\d{4})\s*\)/;
const PACK = /^(?:\d{1,3}\s*x\s*)?\d{1,4}(?:,\d{1,3})?\s*(?:l|ml|cl|kg|g)$/i;
const UNIT_PRICE = new RegExp(String.raw`^${AMOUNT}\s*€\s*/\s*(l|kg)$`, "i");
const DEPOSIT = new RegExp(String.raw`^${AMOUNT}\s*€\s*Pfand$`, "i");

/** The pieces of the line under a product's name; a validity in brackets ends the first two dates of an offer. */
export function boxText(line: string): BoxText {
  const out: BoxText = {};
  const validity = VALIDITY.exec(line);
  const from = validity ? germanDay(validity[1]) : undefined;
  const until = validity ? germanDay(validity[2]) : undefined;
  if (from && until && from <= until) Object.assign(out, { from, until });
  for (const part of line.replace(VALIDITY, " ").split("|")) {
    const seg = part.replace(/\s+/g, " ").trim();
    const unit = UNIT_PRICE.exec(seg);
    const deposit = DEPOSIT.exec(seg);
    if (unit) out.unitPriceText ??= unitPriceText(number(unit[1], unit[2]), unit[3].toLowerCase());
    else if (deposit) out.deposit ??= plausibleDeposit(number(deposit[1], deposit[2]));
    else if (PACK.test(seg)) out.sizeText ??= seg.slice(0, MAX_SIZE_TEXT);
  }
  return out;
}

/** The price of a box as euros: strict text, then the shared plausibility test. */
export const boxPrice = (value: string): number | undefined => plausiblePrice(euroText(text(value, 30)));

/** The title and brand of a box from its two headings: the second heading names the product, the first the brand; with one heading it is the title. */
export function names(h3: string, h4: string): { title: string; brand?: string } | undefined {
  const first = text(h3, MAX_TITLE);
  const second = text(h4, MAX_TITLE);
  const brand = second ? first.slice(0, MAX_BRAND) : "";
  const title = second || first;
  return title ? { title, ...(brand ? { brand } : {}) } : undefined;
}
