import { describe, expect, it } from "vitest";
import {
  candidatesFor,
  findKauflandMarkets,
  MAX_CANDIDATES,
  parseSitemap,
  parseStore,
  SITEMAP_PATH,
  storePath,
} from "../../src/chains/kauflandMarkets";
import { FetchFailure } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { sitemap, storeJson } from "./kauflandFixtures";

const ORIGIN = "https://filiale.kaufland.de";

describe("parseSitemap", () => {
  it("reads the store pages with their ids and ignores everything else", () => {
    const xml = sitemap(
      ["hamm-mitte-1430", "ingolstadt-muenchener-str--1323", "hamm-mitte-1430"],
      [
        "<url><loc>https://filiale.kaufland.de/angebote.html</loc></url>",
        "<url><loc>https://evil.example/service/filiale/boese-1111.html</loc></url>",
        "<url><loc>https://www.kaufland.de/service/filiale/boese-2222.html</loc></url>",
        "<url><loc>https://filiale.kaufland.de/service/filiale/../x-3333.html</loc></url>",
        "<url><loc>https://filiale.kaufland.de/service/filiale/ohne-nummer.html</loc></url>",
      ].join(""),
    );
    expect(parseSitemap(xml)).toEqual([
      { id: "DE1430", slug: "hamm-mitte" },
      { id: "DE1323", slug: "ingolstadt-muenchener-str-" },
    ]);
  });

  it("reads nothing from garbage and caps the number of stores", () => {
    expect(parseSitemap("<html>")).toEqual([]);
    const many = sitemap(Array.from({ length: 4000 }, (_, i) => `ort-${1000 + i}`));
    expect(parseSitemap(many).length).toBeLessThanOrEqual(3000);
  });
});

describe("candidatesFor", () => {
  const stores = parseSitemap(
    sitemap([
      "hamm-mitte-1430",
      "hamm-heessen-1440",
      "hammelburg-1500",
      "duesseldorf-nord-1600",
      "frankfurt-am-main-ost-1700",
    ]),
  );

  it("matches the town as a whole word of the start of the slug", () => {
    expect(candidatesFor(stores, "Hamm").map((s) => s.id)).toEqual(["DE1430", "DE1440"]);
    expect(candidatesFor(stores, "Düsseldorf").map((s) => s.id)).toEqual(["DE1600"]);
    expect(candidatesFor(stores, "Frankfurt am Main").map((s) => s.id)).toEqual(["DE1700"]);
    expect(candidatesFor(stores, "")).toEqual([]);
    expect(candidatesFor(stores, "Nirgendwo")).toEqual([]);
  });

  it("reads at most 40 stores", () => {
    const berlin = parseSitemap(sitemap(Array.from({ length: 60 }, (_, i) => `berlin-b${i}-${2000 + i}`)));
    expect(candidatesFor(berlin, "Berlin")).toHaveLength(MAX_CANDIDATES);
  });
});

describe("parseStore", () => {
  it("makes a market with name, street and town", () => {
    expect(
      parseStore(
        storeJson("DE1430", { cn: "Kaufland Hamm-Mitte", sn: "Beispielplatz 2-4", pc: "59063", t: "Hamm" }),
        "DE1430",
      ),
    ).toEqual({
      chain: "kaufland",
      id: "DE1430",
      label: "Kaufland Hamm-Mitte, Beispielplatz 2-4, 59063 Hamm",
      zip: "59063",
      town: "Hamm",
    });
  });

  it("rejects another store's file, a bad postcode, a missing town and garbage", () => {
    expect(parseStore(storeJson("DE9999"), "DE1430")).toBeNull();
    expect(parseStore(storeJson("DE1430", { pc: "123" }), "DE1430")).toBeNull();
    expect(parseStore(storeJson("DE1430", { t: "" }), "DE1430")).toBeNull();
    expect(parseStore("nope", "DE1430")).toBeNull();
    expect(parseStore(storeJson("../x"), "../x")).toBeNull();
  });

  it("makes plain text of hostile names", () => {
    const m = parseStore(storeJson("DE1430", { cn: "<b>Kauf</b>land\n# X [[y]]", sn: "A|B" }), "DE1430")!;
    expect(m.label).not.toMatch(/[<>\n]/);
    expect(m.label).toContain("[[y]]");
  });
});

describe("findKauflandMarkets", () => {
  const slugs = ["beispielstadt-nord-1001", "beispielstadt-sued-1002", "beispielstadt-ost-1003", "anderswo-1004"];
  const table = (over: Record<string, string | FetchFailure> = {}) => ({
    [SITEMAP_PATH]: sitemap(slugs),
    [storePath("DE1001")]: storeJson("DE1001", { pc: "12345" }),
    [storePath("DE1002")]: storeJson("DE1002", { pc: "12347" }),
    [storePath("DE1003")]: storeJson("DE1003", { pc: "12345" }),
    ...over,
  });

  it("reads the sitemap and the store files of the town's candidates, and puts the postcode first", async () => {
    const { get, calls } = fakeGet(table(), ORIGIN);
    const found = await findKauflandMarkets({ zip: "12347", town: "Beispielstadt" }, get);
    expect(found.map((m) => m.id)).toEqual(["DE1002", "DE1001", "DE1003"]);
    expect(calls.map((c) => c.url.replace(ORIGIN, ""))).toEqual([
      SITEMAP_PATH,
      storePath("DE1001"),
      storePath("DE1002"),
      storePath("DE1003"),
    ]);
  });

  it("never reads the disallowed store finder or another host", async () => {
    const { get, calls } = fakeGet(table(), ORIGIN);
    await findKauflandMarkets({ town: "Beispielstadt" }, get);
    for (const c of calls) {
      expect(c.url).toMatch(/^https:\/\/filiale\.kaufland\.de\//);
      expect(c.url).not.toMatch(/klstorefinder|storefinder_/);
    }
  });

  it("finds nothing and sends nothing without a town", async () => {
    const { get, calls } = fakeGet(table(), ORIGIN);
    expect(await findKauflandMarkets({ zip: "12345" }, get)).toEqual([]);
    expect(await findKauflandMarkets({}, get)).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("skips a store file that is missing or broken", async () => {
    const { get } = fakeGet(table({ [storePath("DE1001")]: "garbage" }), ORIGIN);
    const found = await findKauflandMarkets({ town: "Beispielstadt" }, get);
    expect(found.map((m) => m.id)).toEqual(["DE1002", "DE1003"]);
    const noFile = table();
    delete (noFile as Record<string, unknown>)[storePath("DE1002")];
    expect(
      (await findKauflandMarkets({ town: "Beispielstadt" }, fakeGet(noFile, ORIGIN).get)).map((m) => m.id),
    ).toEqual(["DE1001", "DE1003"]);
  });

  it("lets a refusal end the search, but returns what it has after a limit", async () => {
    const blocked = fakeGet(table({ [SITEMAP_PATH]: new FetchFailure("blocked", "no") }), ORIGIN);
    await expect(findKauflandMarkets({ town: "Beispielstadt" }, blocked.get)).rejects.toMatchObject({
      kind: "blocked",
    });
    const limit = fakeGet(table({ [storePath("DE1002")]: new FetchFailure("limit", "spent") }), ORIGIN);
    const found = await findKauflandMarkets({ town: "Beispielstadt" }, limit.get);
    expect(found.map((m) => m.id)).toEqual(["DE1001"]);
    expect(limit.calls).toHaveLength(3);
  });

  it("finds nothing when the sitemap is not there", async () => {
    expect(await findKauflandMarkets({ town: "Beispielstadt" }, fakeGet({}, ORIGIN).get)).toEqual([]);
  });
});
