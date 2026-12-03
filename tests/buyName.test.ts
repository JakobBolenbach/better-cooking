// The name to buy by (src/buyName.ts) and what it does in the matcher, the plan's wanted list and the chains' searches (#238).
import { describe, expect, it } from "vitest";
import { buyNames, withoutOptional } from "../src/buyName";
import { fetchAldiRegular, SITEMAP_PATH } from "../src/chains/aldiNordRegular";
import { fetchGlobusRegular, searchTerm } from "../src/chains/globusRegular";
import type { Market, WantedItem } from "../src/chains/types";
import { dueItems, wantedOf } from "../src/fetchPlan";
import type { CatalogHeader, RegularRow } from "../src/priceCatalog";
import { matchProducts, prepareItem, prepareProduct, scoreProduct } from "../src/productMatch";
import { fakeGet } from "./chains/fakeGet";
import { productPage, sitemap } from "./chains/aldiNordFixtures";
import { suggest } from "./chains/globusFixtures";

const score = (item: string, title: string) => scoreProduct(prepareItem(item), prepareProduct({ title }));

describe("buyNames", () => {
  it("keeps a decimal comma between digits, any other comma goes", () => {
    expect(buyNames("Joghurt (3,5%)")).toEqual(["Joghurt 3,5%"]);
    expect(buyNames("Milch, 1,5%")).toEqual(["Milch 1,5%"]);
    expect(buyNames("Walnusskerne, schwarz")).toEqual(["Walnusskerne schwarz"]);
    expect(prepareItem(buyNames("Joghurt 3,5%")[0]).numbers).toEqual(["p3.5"]);
  });
  it("is the plain name, the preparation words go", () => {
    expect(buyNames("frisch gemahlener Pfeffer")).toEqual(["Pfeffer"]);
    expect(buyNames("geriebene Muskatnuss")).toEqual(["Muskatnuss"]);
    expect(buyNames("Muskatnuss, gerieben")).toEqual(["Muskatnuss"]);
    expect(buyNames("freshly ground pepper")).toEqual(["pepper"]);
  });
  it("keeps the preparation of anything that is not a plain spice: it makes another product", () => {
    expect(buyNames("gehackte Tomaten")).toEqual(["gehackte Tomaten"]);
    expect(buyNames("geriebener Käse")).toEqual(["geriebener Käse"]);
    expect(buyNames("gehackte Mandeln")).toEqual(["gehackte Mandeln"]);
    expect(buyNames("gemahlene Mandeln")).toEqual(["gemahlene Mandeln"]);
    expect(buyNames("fein gehackter Koriander")).toEqual(["gehackter Koriander"]);
  });
  it("never reads the noun Gehacktes as a participle", () => {
    expect(buyNames("gemischtes Gehacktes")).toEqual(["gemischtes Gehacktes"]);
    expect(buyNames("Gehacktes vom Rind")).toEqual(["Gehacktes vom Rind"]);
    expect(buyNames("Gehacktes, gemischt")).toEqual(["Gehacktes gemischt"]);
    expect(prepareItem("gemischtes Gehacktes").words.length).toBeGreaterThan(0);
    expect(prepareItem("Gehacktes vom Rind").words).toContain("gehackt");
  });
  it("keeps the words that make another product", () => {
    expect(buyNames("getrocknete Petersilie")).toEqual(["getrocknete Petersilie"]);
    expect(buyNames("geschälte Tomaten")).toEqual(["geschälte Tomaten"]);
    expect(buyNames("TK-Spinat")).toEqual(["TK-Spinat"]);
  });
  it("keeps a name that is nothing but preparation", () => {
    expect(buyNames("Gehacktes")).toEqual(["Gehacktes"]);
    expect(withoutOptional("gerieben")).toBe("gerieben");
  });
  it("tries the main name, then the alternative", () => {
    expect(buyNames("schwarze Walnusskerne (ersatzweise normale Walnusskerne)")).toEqual([
      "schwarze Walnusskerne",
      "normale Walnusskerne",
    ]);
    expect(buyNames("Butter oder Margarine")).toEqual(["Butter", "Margarine"]);
    expect(buyNames("Walnusskerne, schwarz (wahlweise Pekannüsse)")).toEqual(["Walnusskerne schwarz", "Pekannüsse"]);
  });
  it("writes the kinds without a comma", () => {
    expect(buyNames("Zucker, braun")).toEqual(["Zucker braun"]);
  });
});

describe("a preparation word of the item is optional in the matcher", () => {
  it("meets a product without it and prefers one with it", () => {
    const plain = score("frisch gemahlener Pfeffer", "Schwarzer Pfeffer");
    const ground = score("frisch gemahlener Pfeffer", "Pfeffer gemahlen");
    expect(plain).not.toBeNull();
    expect(ground).not.toBeNull();
    expect(ground!).toBeGreaterThan(plain!);
    expect(score("geriebene Muskatnuss", "Muskatnuss")).not.toBeNull();
    expect(score("geriebene Muskatnuss", "Muskatnuss gerieben")).toBeGreaterThan(
      score("geriebene Muskatnuss", "Muskatnuss")!,
    );
  });
  it("never lets the bonus make up for a missing key word", () => {
    expect(score("gemahlener Zimt", "Pfeffer gemahlen")).toBeNull();
  });
  it("does not make a word optional that makes another product", () => {
    expect(score("getrocknete Petersilie", "Petersilie glatt")).toBeNull();
    expect(score("getrocknete Petersilie", "Petersilie getrocknet")).not.toBeNull();
    expect(prepareItem("geschälte Tomaten").words).toContain("geschalt");
  });
  it("lets a product with the word pass the processed-word guard", () => {
    // "gehackt" is a processed word of the product list; the item asked for it as preparation, so a title with it is no reason to reject.
    expect(score("gehackte Mandeln", "Mandeln gehackt")).not.toBeNull();
  });
  it("keeps the preparation of tomatoes, cheese and almonds required", () => {
    expect(score("gehackte Tomaten", "Rispentomaten")).toBeNull();
    expect(score("gehackte Tomaten", "Tomaten gehackt Dose")).not.toBeNull();
    expect(score("geriebener Käse", "Gouda am Stück")).toBeNull();
    expect(score("gehackte Mandeln", "Mandeln ganz")).toBeNull();
    expect(score("gemahlene Mandeln", "Mandeln ganz")).toBeNull();
  });
  it("reads only the main name of an item with oder", () => {
    expect(prepareItem("Butter oder Margarine").words).toEqual(["butter"]);
  });
});

describe("precision before coverage grows", () => {
  it.each([
    ["Salz", "Geschirrspülsalz"],
    ["Salz", "Gewürzsalz"],
    ["Zitrone", "Duschgel Zitrone"],
    ["Zitronen", "Spülmittel Zitrone"],
    ["Salz", "elektrische Salz Pfeffermühle"],
    ["Reis", "Milchreis"],
    ["Ingwer", "Ingwer Shot"],
  ])("%s is not %s", (item, title) => {
    expect(score(item, title)).toBeNull();
  });
  it("lets an item that names the non-food thing itself meet it", () => {
    expect(score("Duschgel", "Duschgel")).not.toBeNull();
    expect(score("Geschirrspülsalz", "Geschirrspülsalz")).not.toBeNull();
  });
  it("still takes the right products", () => {
    expect(score("Salz", "Jodiertes Speisesalz")).not.toBeNull();
    expect(score("Zitrone", "Zitronen")).not.toBeNull();
    expect(score("Reis", "Basmatireis")).not.toBeNull();
    expect(score("Reis", "Langkornreis")).not.toBeNull();
    expect(score("Ingwer", "Ingwer")).not.toBeNull();
  });
  it("does not turn food away: a filled mill, a brand with Mühle, cloves, soap named by the item", () => {
    expect(score("Pfeffer", "Pfeffer schwarz Mühle 50 g")).not.toBeNull();
    expect(score("Salz", "Meersalz Mühle 90 g")).not.toBeNull();
    expect(score("Rapsöl", "Teutoburger Ölmühle Rapsöl")).not.toBeNull();
    expect(score("Wurst", "Rügenwalder Mühle Wurst")).not.toBeNull();
    expect(score("Nelken", "Gewürznelken ganz")).not.toBeNull();
    expect(score("Seife", "Flüssigseife Rose")).not.toBeNull();
    expect(score("Seife", "Seife")).not.toBeNull();
    expect(score("Gurke", "Gewürzgurken")).toBeNull();
  });
  it("reads the slug spelling of a sitemap (ue for ü)", () => {
    expect(score("Salz", "geschirrspuelsalz")).toBeNull();
    expect(score("Salz", "gewuerzsalz")).toBeNull();
  });
});

const header = (misses: CatalogHeader["misses"] = []): CatalogHeader => ({ chain: "aldi-nord", sources: [], misses });
const row = (product: string): RegularRow => ({
  product,
  id: "1",
  brand: "",
  price: 1,
  amount: "50 g",
  unitPrice: "",
  seen: "2026-12-01",
  kind: "regular",
  page: "/produkt/x-1.html",
});

describe("what is wanted from the stores", () => {
  const item = (name: string) => ({ key: "k", name });
  it("asks for the buy name once, however the list writes it", () => {
    const wanted = wantedOf([item("frisch gemahlener Pfeffer"), item("Pfeffer"), item("geriebene Muskatnuss")]);
    expect(wanted.map((w) => w.name)).toEqual(["Pfeffer", "Muskatnuss"]);
    expect(wanted[0]).toMatchObject({ listName: "frisch gemahlener Pfeffer" });
  });
  it("does not drop an item whose words all read as neutral: it falls back to the list key", () => {
    const wanted = wantedOf([
      { key: "gemischt", name: "gemischt" },
      { key: "k2", name: "gemischtes Gehacktes" },
    ]);
    expect(wanted.map((w) => w.key)).toEqual(["gemischt", "gehackt"]);
  });
  it("carries the alternative and puts it into the key", () => {
    const [w] = wantedOf([item("schwarze Walnusskerne (ersatzweise normale Walnusskerne)")]);
    expect(w).toMatchObject({ name: "schwarze Walnusskerne", alt: ["normale Walnusskerne"] });
    expect(w.key).toContain("|");
  });
  it("a remembered miss under the key of the old name does not block the buy name", () => {
    const [w] = wantedOf([item("frisch gemahlener Pfeffer")]);
    const oldMiss = header([{ key: "frisch gemahl pfeffer", day: "2026-12-01" }]);
    expect(dueItems([w], { header: oldMiss, regular: [] }, "2026-12-02").map((i) => i.name)).toEqual(["Pfeffer"]);
    const sameMiss = header([{ key: w.key, day: "2026-12-01" }]);
    expect(dueItems([w], { header: sameMiss, regular: [] }, "2026-12-02")).toEqual([]);
  });
  it("a miss of the main name alone does not block a name with an alternative", () => {
    const [w] = wantedOf([item("schwarze Walnusskerne (ersatzweise normale Walnusskerne)")]);
    const oldMiss = header([{ key: "schwarz walnussker", day: "2026-12-01" }]);
    expect(dueItems([w], { header: oldMiss, regular: [] }, "2026-12-02")).toHaveLength(1);
  });
  it("a stored row of the alternative makes the item fresh", () => {
    const [w] = wantedOf([item("schwarze Walnusskerne (ersatzweise normale Walnusskerne)")]);
    expect(dueItems([w], { header: header(), regular: [row("Walnusskerne")] }, "2026-12-02")).toEqual([]);
  });
});

describe("the Aldi search tries the alternative after the main name", () => {
  const SITE = sitemap([
    "/produkt/schwarze-walnusskerne-1.html",
    "/produkt/walnusskerne-2.html",
    "/produkt/muskatnuss-3.html",
  ]);
  const wanted = (extra: Partial<WantedItem>): WantedItem => ({ key: "w", name: "schwarze Walnusskerne", ...extra });

  it("reads the pages of the main name first and stops when one gave a price", async () => {
    const { get, calls } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/schwarze-walnusskerne-1.html": productPage({
        id: "1",
        name: "Schwarze Walnusskerne",
        price: 3.49,
        unit: "100-g-Packung",
      }),
      "/produkt/walnusskerne-2.html": productPage({
        id: "2",
        name: "Walnusskerne",
        price: 2.49,
        unit: "200-g-Packung",
      }),
    });
    const out = await fetchAldiRegular([wanted({ alt: ["normale Walnusskerne"] })], get, "2026-12-02");
    expect(out.products.map((p) => p.id)).toEqual(["1"]);
    expect(calls.some((c) => c.url.includes("walnusskerne-2"))).toBe(false);
  });
  it("tries the alternative when the pages of the main name gave nothing, and no miss is left", async () => {
    const { get } = fakeGet({
      [SITEMAP_PATH]: sitemap(["/produkt/walnusskerne-2.html"]),
      "/produkt/walnusskerne-2.html": productPage({
        id: "2",
        name: "Walnusskerne",
        price: 2.49,
        unit: "200-g-Packung",
      }),
    });
    const out = await fetchAldiRegular([wanted({ alt: ["normale Walnusskerne"] })], get, "2026-12-02");
    expect(out.products.map((p) => p.id)).toEqual(["2"]);
    expect(out.misses).toEqual([]);
  });
  it("is a miss when neither name finds a product", async () => {
    const { get } = fakeGet({ [SITEMAP_PATH]: sitemap(["/produkt/muskatnuss-3.html"]) });
    const out = await fetchAldiRegular([wanted({ alt: ["normale Walnusskerne"] })], get, "2026-12-02");
    expect(out.misses).toEqual(["w"]);
  });
});

describe("the Globus search", () => {
  const MARKET: Market = { chain: "globus", id: "mus/musterstadt", label: "Musterstadt" };
  const BASE = "https://produkte.globus.de";
  const url = (term: string) => `/musterstadt/suggest?search=${encodeURIComponent(term)}`;
  const NUESSE = suggest([
    { id: "4000000000042", name: "Walnusskerne 200g", price: "2,99 €", unit: "14,95 € / 1&nbsp;kg" },
  ]);
  const COVER = [
    { id: "999", title: "Zzz Beispiel", price: 9.99, from: "2026-12-07", until: "2026-12-12", kind: "offer" as const },
  ];

  it("sends the buy name: no preparation word, no alternative, no comma", () => {
    expect(searchTerm("frisch gemahlener Pfeffer")).toBe("Pfeffer");
    expect(searchTerm("schwarze Walnusskerne (ersatzweise normale Walnusskerne)")).toBe("schwarze Walnusskerne");
    expect(searchTerm("Zucker, braun")).toBe("Zucker braun");
  });
  it("searches the alternative only when the main name found nothing", async () => {
    const { get, calls } = fakeGet(
      { [url("schwarze Walnusskerne")]: suggest([]), [url("normale Walnusskerne")]: NUESSE },
      BASE,
    );
    const out = await fetchGlobusRegular(
      MARKET,
      [{ key: "w", name: "schwarze Walnusskerne", alt: ["normale Walnusskerne"] }],
      get,
      "2026-12-08",
      COVER,
    );
    expect(calls.map((c) => decodeURIComponent(c.url.split("search=")[1]))).toEqual([
      "schwarze Walnusskerne",
      "normale Walnusskerne",
    ]);
    expect(out.products.map((p) => p.id)).toEqual(["4000000000042"]);
    expect(out.misses).toEqual([]);
  });
});

describe("matchProducts with an alternative is the caller's loop", () => {
  it("the alternative name matches by itself", () => {
    expect(matchProducts("normale Walnusskerne", [{ title: "Walnusskerne" }]).length).toBe(1);
  });
});

describe("Type and percent numbers in the match", () => {
  const meets = (item: string, title: string) => score(item, title) !== null;
  it("a title without a Type leaves the item's Type open", () => {
    expect(meets("Dinkelmehl Type 630", "Dinkelmehl 1 kg")).toBe(true);
    expect(meets("Weizenmehl Type 550", "Weizenmehl 1 kg")).toBe(true);
    expect(meets("Weizenmehl Type 1050", "Weizenmehl")).toBe(true);
  });
  it("a contradicting Type rejects, two digits are read", () => {
    expect(meets("Weizenmehl Type 1050", "Weizenmehl Type 405")).toBe(false);
    expect(meets("Weizenmehl Type 00", "Weizenmehl Type 405")).toBe(false);
    expect(meets("Weizenmehl Type 550", "Weizenmehl Type 550")).toBe(true);
  });
  it("a percent stays mandatory", () => {
    expect(meets("Milch 1,5%", "Frische Vollmilch 3,5% 1 l")).toBe(false);
    expect(meets("Milch 1,5%", "H-Milch 1,5% 1 l")).toBe(true);
    expect(meets("Schokolade 70%", "Milka Alpenmilch Schokolade 100 g")).toBe(false);
    expect(meets("Quark 40%", "Magerquark 250 g")).toBe(false);
  });
});
