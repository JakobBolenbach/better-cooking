// Self-written pages in the structure of the Aldi Süd site (a Nuxt page with schema.org JSON-LD and a price block), with invented products, for
// tests/chains/aldiSuedRegular*.test.ts. The structure follows the real pages (checked 03.12.2026); no text, name or number of the real site is copied.

export const ORIGIN = "https://www.aldi-sued.de";

export interface PageSpec {
  /** The slug without the article number ("probe-milch-1-l"). */
  slug: string;
  id?: string;
  name: string;
  brand?: string;
  /** The price in the JSON-LD Offer (a string, as the site writes it). */
  ld?: string;
  /** The price the price block shows ("1,15 €"). */
  shown?: string;
  size?: string;
  /** The unit line in parentheses ("(1,15 €/1 l)"). */
  per?: string;
  deposit?: string;
  /** A struck-through earlier price: the page shows a reduction. */
  was?: string;
  /** Breadcrumb categories (default: a food category). */
  categories?: string[];
  noLd?: boolean;
  /** No price block of the page's own product. */
  noBlock?: boolean;
  currency?: string;
}

const embed = (value: unknown): string => JSON.stringify(value).replace(/</g, "\\u003c");

/** The product path of a spec ("/produkt/<slug>-<id>"). */
export const pathOf = (p: Pick<PageSpec, "slug" | "id">): string =>
  `/produkt/${p.slug}-${p.id ?? "000000000000100001"}`;

/** A product page: the breadcrumb and the product as JSON-LD, then the markup of the price block. */
export function productPage(p: PageSpec): string {
  const id = p.id ?? "000000000000100001";
  const url = `${ORIGIN}/produkt/${p.slug}-${id}`;
  const crumbs = (p.categories ?? ["Probe-Lebensmittel", "Probe-Molkerei"]).map((name, i) => ({
    "@type": "ListItem",
    position: i + 1,
    name,
    item: `${ORIGIN}/produkte/x/k/${i}`,
  }));
  const product = {
    offers: {
      "@type": "Offer",
      url,
      price: p.ld ?? "1.15",
      priceCurrency: p.currency ?? "EUR",
      itemCondition: "https://schema.org/NewCondition",
    },
    image: ["https://images.example.test/a.jpg"],
    "@type": "Product",
    name: p.name,
    description: "Description that must not be kept",
    "@context": "https://schema.org/",
    ...(p.brand ? { brand: { "@type": "Brand", name: p.brand } } : {}),
  };
  const shown = p.shown ?? "1,15 €";
  const price = p.was
    ? `<span class="base-price__regular"><ins class="base-price__discounted" aria-label="Reduzierter Preis: ${shown}">${shown}</ins></span><span class="base-price__was-price"><del aria-label="Originalpreis: ${p.was}">${p.was}</del></span>`
    : `<span class="base-price__regular"><span>${shown}</span></span>`;
  const deposit = p.deposit ? `<span class="base-price__deposit">+ ${p.deposit} Pfand EINWEG</span>` : "";
  const unit = `<span class="product-details__unit-of-measurement">${p.size ?? "1 l"} ${p.per ?? "(1,15 €/1 l)"}</span>`;
  const ld = p.noLd
    ? ""
    : `<script type="application/ld+json">${embed({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs })}</script><script type="application/ld+json">${embed(product)}</script>`;
  // The page also lists another product that is on offer (a recommendation tile): its markup must not count for this product.
  const tile = `<div class="product-tile"><div class="base-price base-price--on-sale"><span class="base-price__regular"><ins class="base-price__discounted">0,75 €</ins></span><span class="base-price__was-price"><del>0,89 €</del></span></div></div>`;
  const block = `<div class="product-details__weight-and-price"><div class="base-price${p.was ? " base-price--on-sale" : ""}">${price}${deposit}</div></div><div class="product-details__text-badges"></div>`;
  return `<!DOCTYPE html><html><head><title>Test</title>${ld}</head><body>${unit}${p.noBlock ? "" : block}${tile}</body></html>`;
}

/** A products sitemap. */
export function sitemap(paths: string[], host = ORIGIN): string {
  const urls = paths.map((p) => `<url><loc>${host}${p}</loc><lastmod>2026-12-01</lastmod></url>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`;
}
