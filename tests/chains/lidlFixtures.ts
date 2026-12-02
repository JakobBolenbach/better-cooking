// Self-written text items in the shape pdf.js gives them for Lidl's flyer (positions, heights and font names copy the structure of the real
// layout; every product name, price and origin here is invented). Page 467 x 794 pt, top-left origin.
import type { TextItem } from "../../src/chains/types";

export const NAME_FONT = "g_d0_f69";
export const SMALL_FONT = "g_d0_f70";
export const PRICE_FONT = "g_d0_f71";

/** One item; `h` is the font size. */
export const t = (str: string, x: number, y: number, h = 10, fontName = NAME_FONT, page = 1): TextItem => ({
  str,
  x,
  y,
  width: str.length * 4,
  height: h,
  fontName,
  page,
});

/** The tile with the price BESIDE the text (layout `side`): name lines (10 pt), small lines (8 pt), price on the baseline of the last line. */
export function sideTile(
  x: number,
  top: number,
  o: { name: string[]; small?: string[]; price: string; priceDx?: number; page?: number },
): TextItem[] {
  const out: TextItem[] = [];
  let y = top;
  for (const n of o.name) {
    out.push(t(n, x, y, 10, NAME_FONT, o.page));
    y += 11;
  }
  for (const s of o.small ?? []) {
    out.push(t(s, x, y, 8, SMALL_FONT, o.page));
    y += 9;
  }
  const last = y - (o.small?.length ? 9 : 11);
  out.push(t(o.price, x + (o.priceDx ?? 56), last, 40, PRICE_FONT, o.page));
  return out;
}

/** The tile with the price BELOW the text (layout `below`), with a badge between them. */
export function belowTile(
  x: number,
  top: number,
  o: { name: string[]; small: string[]; price: string; badge?: string; page?: number },
): TextItem[] {
  const out = [...sideTile(x, top, { ...o, price: "0.00" }).filter((i) => i.height < 40)];
  const last = Math.max(...out.map((i) => i.y));
  if (o.badge) out.push(t(o.badge, x + 5, last + 23, 20, "g_d0_f227", o.page));
  out.push(t(o.price, x + 1, last + 60, 40, PRICE_FONT, o.page));
  return out;
}

export const header = (text = "Ab Mo. 30.11. bis Sa. 5.12.", page = 1): TextItem =>
  t(text, 14, 30, 9, "g_d0_f66", page);

/** A page of the invented flyer: fresh produce (side layout), a packaged product with a unit price, and a "Mit Lidl Plus" price. */
export function producePage(): TextItem[] {
  return [
    header(),
    ...sideTile(157, 261, {
      name: ["Beispiel Paprika", "Mix"],
      small: ["Ursprung: Spanien", "Klasse I", "Je 1 kg"],
      price: "2.99*",
      priceDx: 56,
    }),
    ...sideTile(321, 223, {
      name: ["Fantasie Dattel", "tomaten"],
      small: ["Ursprung: Spanien", "Klasse I", "Je 500 g", "1 kg = 3.78"],
      price: "1.89*",
      priceDx: 52,
    }),
    t("Mit Lidl Plus", 377, 190, 7, "g_d0_f63"),
    ...sideTile(321, 430, {
      name: ["Beispiel Lauch", "zwiebeln"],
      small: ["Ursprung: Ägypten", "Klasse I", "Je Bund"],
      price: "0.45*",
      priceDx: 75,
    }),
  ];
}
