import { describe, expect, it } from "vitest";
import { forgetSitemaps } from "../../src/chains/aldiRegularRun";
import { fetchAldiSuedRegular, parseProductPage, SITEMAP_PATH } from "../../src/chains/aldiSuedRegular";
import type { WantedItem } from "../../src/chains/types";
import { ORIGIN, pathOf, productPage, sitemap, type PageSpec } from "./aldiSuedRegularFixtures";
import { fakeGet } from "./fakeGet";

const TODAY = "2026-12-03";
const item = (name: string): WantedItem => ({ key: name.toLowerCase(), name });
const spec = (n: number, name: string, extra: Partial<PageSpec> = {}): PageSpec => ({
  slug: name.toLowerCase().replace(/ /g, "-"),
  id: `00000000000010${String(n).padStart(4, "0")}`,
  name,
  ld: "2.19",
  shown: "2,19 €",
  ...extra,
});
/** A variant that is not sold: a complete record, but no price in it and none in the price block. */
const unsold = (n: number, name: string): PageSpec => spec(n, name, { ld: "", shown: "" });

describe("a record without a price", () => {
  it("is 'no price today', like an offer: no row, and it is read (not a sign of a changed layout)", () => {
    expect(parseProductPage(productPage(unsold(1, "Probe-Butter")))).toEqual({
      onOffer: true,
      noPrice: true,
      title: "Probe-Butter",
    });
  });

  it("is still not trusted when the page shows a price beside it, or when the price it states is not a price", () => {
    expect(parseProductPage(productPage(spec(1, "Probe-Butter", { ld: "", shown: "2,19 €" })))).toBeNull();
    expect(parseProductPage(productPage(spec(1, "Probe-Butter", { ld: "abc", shown: "" })))).toBeNull();
  });

  it("two such pages before a page with a price do not make the run `changed`", async () => {
    const a = unsold(1, "Probe-Butter");
    const b = unsold(2, "Probe-Honig");
    const c = spec(3, "Probe-Quark");
    const { get } = fakeGet(
      {
        [SITEMAP_PATH]: sitemap([pathOf(a), pathOf(b), pathOf(c)]),
        [pathOf(a)]: productPage(a),
        [pathOf(b)]: productPage(b),
        [pathOf(c)]: productPage(c),
      },
      ORIGIN,
    );
    const wanted = [item("Probe-Butter"), item("Probe-Honig"), item("Probe-Quark")];
    const out = await fetchAldiSuedRegular(wanted, get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.products.map((p) => p.title)).toEqual(["Probe-Quark"]);
    expect(out.misses).toEqual([]);
    expect(out.later?.sort()).toEqual(["probe-butter", "probe-honig"]);
    expect(out.note).toMatch(/2 product page\(s\) state no price today/);
  });
});

describe("pages without a price", () => {
  const sold = (n: number, name: string): PageSpec => spec(n, name);
  const run = (pages: PageSpec[], wanted: string[]) => {
    const table: Record<string, string> = { [SITEMAP_PATH]: sitemap(pages.map(pathOf)) };
    for (const p of pages) table[pathOf(p)] = productPage(p);
    return fetchAldiSuedRegular(wanted.map(item), fakeGet(table, ORIGIN).get, TODAY);
  };

  it("a variant that is not sold does not end the item: the next candidate gives the row", async () => {
    const out = await run([unsold(1, "Probe-Butter"), sold(2, "Probe-Butter Bio")], ["Probe-Butter"]);
    expect(out.products.map((p) => p.title)).toEqual(["Probe-Butter Bio"]);
    expect(out.later ?? []).toEqual([]);
    expect(out.misses).toEqual([]);
  });

  it("an item that met only a variant that is not sold rests as `later`, not as a 30-day miss", async () => {
    const out = await run([unsold(1, "Probe-Butter"), sold(3, "Probe-Quark")], ["Probe-Butter", "Probe-Quark"]);
    expect(out).toMatchObject({ status: "ok", misses: [], later: ["probe-butter"] });
    expect(out.products).toHaveLength(1);
  });

  it("two such pages and not one page with a price are a changed layout, not 'ok' (the prices may sit elsewhere now)", async () => {
    const out = await run([unsold(1, "Probe-Butter"), unsold(2, "Probe-Honig")], ["Probe-Butter", "Probe-Honig"]);
    expect(out.status).toBe("changed");
    expect(out.products).toEqual([]);
  });

  it("one such page alone is still 'no price today'", async () => {
    const out = await run([unsold(1, "Probe-Butter")], ["Probe-Butter"]);
    expect(out).toMatchObject({ status: "ok", later: ["probe-butter"] });
  });
});

describe("the pages of an item and the sitemap", () => {
  const a = spec(1, "Probe-Butter");
  const b = spec(2, "Probe-Butter Bio", { ld: "2.29", shown: "2,29 €" });
  const table = (): Record<string, string> => ({
    [SITEMAP_PATH]: sitemap([pathOf(a), pathOf(b)]),
    [pathOf(a)]: productPage(a),
    [pathOf(b)]: productPage(b),
  });

  it("ends an item at the first page that gives a price: the large second page is not read", async () => {
    const g = fakeGet(table(), ORIGIN);
    const out = await fetchAldiSuedRegular([item("Probe-Butter")], g.get, TODAY);
    expect(out.products).toHaveLength(1);
    expect(g.calls.filter((c) => c.options?.product)).toHaveLength(1);
  });

  it("reads at most two pages for an item", async () => {
    const more = [1, 2, 3, 4].map((n) =>
      spec(n, `Probe-Butter ${["Bio", "Salz", "Alpen", "Weide"][n - 1]}`, { ld: "", shown: "" }),
    );
    const pages = Object.fromEntries(more.map((p) => [pathOf(p), productPage(p)]));
    const g = fakeGet({ ...pages, [SITEMAP_PATH]: sitemap(more.map(pathOf)) }, ORIGIN);
    await fetchAldiSuedRegular([item("Probe-Butter")], g.get, TODAY);
    expect(g.calls.filter((c) => c.options?.product).length).toBeLessThanOrEqual(2);
  });

  it("asks for the sitemap once a day per host, however often it runs, and again the next day", async () => {
    const g = fakeGet(table(), ORIGIN);
    await fetchAldiSuedRegular([item("Probe-Butter")], g.get, TODAY);
    await fetchAldiSuedRegular([item("Probe-Butter")], g.get, TODAY);
    expect(g.calls.filter((c) => c.url.endsWith(SITEMAP_PATH))).toHaveLength(1);
    await fetchAldiSuedRegular([item("Probe-Butter")], g.get, "2026-12-04");
    expect(g.calls.filter((c) => c.url.endsWith(SITEMAP_PATH))).toHaveLength(2);
    forgetSitemaps();
    await fetchAldiSuedRegular([item("Probe-Butter")], g.get, "2026-12-04");
    expect(g.calls.filter((c) => c.url.endsWith(SITEMAP_PATH))).toHaveLength(3);
  });

  it("an item whose page shows an offer price is reported as `later`, with no row and no miss", async () => {
    const o = spec(5, "Probe-Honig", { ld: "1.99", shown: "1,99 €", was: "2,49 €" });
    const g = fakeGet({ [SITEMAP_PATH]: sitemap([pathOf(o)]), [pathOf(o)]: productPage(o) }, ORIGIN);
    const out = await fetchAldiSuedRegular([item("Probe-Honig")], g.get, TODAY);
    expect(out).toMatchObject({ status: "ok", products: [], misses: [], later: ["probe-honig"] });
  });
});
