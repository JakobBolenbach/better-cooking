// What the Aldi Nord pages (Next.js, rendered on the server) have in common, issue #238: the host, the embedded data of a page, and the
// unit price text of a product. The offers parser (aldiNord.ts) and the regular-price parser (aldiNordRegular.ts) both read it.
// Pure, no Obsidian, no network. Tests: tests/chains/aldiNord.test.ts.

import { parseJson } from "../socialText";
import { asRecord, scriptJson, unitPriceText } from "./common";

export const HOST = "www.aldi-nord.de";
export const ORIGIN = `https://${HOST}`;

/**
 * An entry of the page's `apiData`, e.g. "OFFER_GET" or "PRODUCT_DETAIL_GET": `__NEXT_DATA__` -> `props.pageProps.apiData` (a JSON
 * string holding a list of `[name, { req, res }]`) -> the entry's `res`. Undefined when any step is missing (the page changed).
 */
export function apiEntry(html: string, name: string): Record<string, unknown> | undefined {
  const next = asRecord(scriptJson(html, "__NEXT_DATA__"));
  const pageProps = asRecord(asRecord(next?.props)?.pageProps);
  const data = typeof pageProps?.apiData === "string" ? parseJson(pageProps.apiData) : undefined;
  if (!Array.isArray(data)) return undefined;
  for (const entry of data) {
    if (Array.isArray(entry) && entry[0] === name) return asRecord(asRecord(entry[1])?.res);
  }
  return undefined;
}

/** The unit scales that name a real per-kilo or per-litre price; others ("Anwendung", "m2", "100 Blatt") give no unit price text. */
const SCALES: Record<string, string> = { kg: "kg", "kg (ATG)": "kg", Liter: "l" };

/** "2,22 EUR/kg" from the page's `basePrice` list (`[{basePriceValue, basePriceScale}]`), or undefined. */
export function baseUnitPrice(basePrice: unknown): string | undefined {
  if (!Array.isArray(basePrice)) return undefined;
  const first = asRecord(basePrice[0]);
  const value = first?.basePriceValue;
  const scale = typeof first?.basePriceScale === "string" ? SCALES[first.basePriceScale] : undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 5000 || !scale) return undefined;
  return unitPriceText(value, scale);
}
