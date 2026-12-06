// The two judgements every bon layout needs and that must not drift apart between chains (ADR 0014): whether a negative line is the discount
// of the item above it, and which line carries the date of the purchase. A chain may add discount words (EDEKA) but never changes the shape.
// Pure, tested in tests/receipts/billRules.test.ts.

/**
 * An item discount by its whole name: `Rabatt`, `Mengenrabatt`, with an optional percent before or after (`30% Rabatt`, `Rabatt 30%`).
 * Anything else (`5% Mitarbeiterrabatt`, `Bonrabatt`, `Rabatt Kaufland Card`, `Rabattcoupon`) is a discount of the bon, not of an item.
 */
const itemDiscountRule = (words: string): RegExp =>
  new RegExp(`^(?:\\d{1,3}\\s*%\\s*)?(?:${words})(?:\\s*\\d{1,3}\\s*%)?$`, "i");

const ITEM_DISCOUNT = itemDiscountRule("(?:mengen)?rabatt");

/** True when the name of a negative line is the discount of the item above it. */
export const isItemDiscount = (name: string): boolean => ITEM_DISCOUNT.test(name.trim());

/**
 * The same rule for a chain that names more discounts of one item (EDEKA: `Aktionsrabatt`, `Preisvorteil`): the extra whole words (lower case,
 * plain letters) join the base words, the percent forms stay the one defined above.
 */
export const itemDiscountNames = (extra: string[]): ((name: string) => boolean) => {
  const rule = itemDiscountRule(`(?:mengen)?rabatt|${extra.join("|")}`);
  return (name) => rule.test(name.trim());
};

const DATE = /\b(\d{2})\.(\d{2})\.(\d{4}|\d{2})\b/;
const TIME = /\b(\d{2}):(\d{2})(?::\d{2})?\b/;
/** The label `Datum` at the start of a line; `Ablaufdatum`, `Gültigkeitsdatum` or `Coupon Datum` do not count. */
const DATE_LABEL = /^\s*datum\b/i;
/** A line about a coupon, a validity or a bonus balance, never the purchase. */
const NOT_PURCHASE = /ablauf|g(?:ü|ue)ltig|einl(?:ö|oe)s|\bbis\b|\bab\b|\bvom\b|\bpunkt|\bbonus|coupon|aktion/i;

function valid(line: string): boolean {
  const d = DATE.exec(line);
  return !!d && +d[1] >= 1 && +d[1] <= 31 && +d[2] >= 1 && +d[2] <= 12;
}

/**
 * The date of the bon: the line that starts with `Datum`; only for a layout that asks for it (`loose`, a bon that may print the date bare) else
 * the first line with a valid date and a time. A coupon, validity or bonus line (`Ablaufdatum`, `Gültigkeitsdatum`, `Aktion bis`) is never the
 * date, whatever it says. The time comes from `Uhrzeit`, else from the date's line.
 */
export function billDate(lines: string[], loose = true): { date?: string; time?: string } {
  const own = lines.filter((l) => !NOT_PURCHASE.test(l));
  const line =
    own.find((l) => DATE_LABEL.test(l) && valid(l)) ?? (loose ? own.find((l) => valid(l) && TIME.test(l)) : undefined);
  const m = line ? DATE.exec(line) : null;
  if (!line || !m) return {};
  const year = m[3].length === 2 ? `20${m[3]}` : m[3];
  const labelled = lines.find((l) => /\buhrzeit\b/i.test(l));
  const t = labelled
    ? TIME.exec(labelled.slice(labelled.search(/uhrzeit/i)))
    : TIME.exec(line.slice((m.index ?? 0) + m[0].length));
  return { date: `${year}-${m[2]}-${m[1]}`, ...(t ? { time: `${t[1]}:${t[2]}` } : {}) };
}
