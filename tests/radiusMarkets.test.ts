// REWE and EDEKA in the radius search (owner decision 15.12.2026, #645): which query each is asked with, one request each, the radius filter, the merge with rows of the
// note, and the failures per chain. Self-written answers with invented markets around Köln; the network only through the injected transport.
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));

import { CHAINS, RADIUS_CHAINS } from "../src/chains";
import type { FetchResponse } from "../src/chains/types";
import { marketQuery, readMarkets, townOfPlace, zipOfPlace } from "../src/radiusMarkets";
import { RadiusSearcher, type RadiusHost } from "../src/radiusService";
import { buildOutcome } from "../src/radiusSearch";
import { RequestGate } from "../src/requestGate";
import { mergeStops, type MergeInput } from "../src/stopsMerge";
import type { Stop } from "../src/stops";
import { searchFill } from "../src/radiusOwn";
import { searchHosts } from "../src/nearHosts";
import { searchPage as edekaPage, MARKETS as EDEKA } from "./chains/edekaFixtures";
import { marketsAnswer } from "./chains/reweFixtures";
import { HOME, instantClock, pages, recorder } from "./radiusFixtures";

const REWE_URL = "https://www.rewe.de/shop/api/marketselection/zipcodes/50667/services/pickup";
const EDEKA_URL = "https://www.edeka.de/maerkte/suche/?suchbegriff=50667";
const refuse = (status: number): FetchResponse => ({ status, text: "", headers: {}, bytes: 0 });

function setup(
  over: { table?: Record<string, string | FetchResponse | Error>; known?: Stop[]; written?: string[] } = {},
) {
  const chains = recorder({ ...pages(), ...over.table });
  const merges: Omit<MergeInput, "written">[] = [];
  const host: RadiusHost = {
    version: "1.2.0",
    enabled: () => true,
    gate: new RequestGate(),
    clock: instantClock(),
    transport: chains.transport,
    geoTransport: recorder({}).transport,
    stores: {
      stops: async () => ({
        stops: (over.known ?? []).map((stop) => ({ stop, source: "table" as const })),
        invalid: [],
      }),
      mergeSearch: async (input) => {
        merges.push(input);
        const existing = (over.known ?? []).map((stop, i) => ({ stop, raw: "", nth: 0, index: i + 1 }));
        return { result: mergeStops(existing, { ...input, written: over.written ?? [] }), reason: "written" };
      },
    },
  };
  return { s: new RadiusSearcher(host), chains, merges };
}

const ZIP = { postcode: "50667", text: "50667 Köln" };
const row = (chainId: string, chain: string, id: string, use: Stop["use"] = "yes", lat?: number): Stop => ({
  chain,
  chainId,
  name: `${chain} Test`,
  address: "",
  id,
  use,
  ...(lat !== undefined ? { lat, lng: 6.9 } : {}),
});

describe("the query of a market search", () => {
  it("takes the saved postcode, else a five digit one in the place text", () => {
    expect(zipOfPlace({ postcode: "50667", text: "Köln" })).toBe("50667");
    expect(zipOfPlace({ text: "50667 Köln" })).toBe("50667");
    expect(zipOfPlace({ text: "Köln 50667, NRW" })).toBe("50667");
    expect(zipOfPlace({ postcode: "5066", text: "Köln" })).toBeUndefined();
    expect(zipOfPlace({ text: "Köln" })).toBeUndefined();
    expect(zipOfPlace({})).toBeUndefined();
  });
  it("a postcode in the place text, which the user sees, wins over a saved one that differs", () => {
    expect(zipOfPlace({ postcode: "10115", text: "50667 Köln" })).toBe("50667");
    expect(zipOfPlace({ postcode: "10115", text: "Köln" })).toBe("10115");
    expect(zipOfPlace({ text: "Hauptstr. 1, 50667 Köln" })).toBe("50667");
    expect(zipOfPlace({ text: "Hauptstr. 1 50667 Köln" })).toBe("50667");
  });
  it("EDEKA without a postcode is asked with the town only: no street, no place of interest, no state", () => {
    // The town saved with the place wins; a text is used only when it is one plain name (older notes).
    expect(marketQuery({ id: "edeka" }, { text: "Dom, Domplatz 1, Köln", town: "Köln" })).toEqual({ town: "Köln" });
    // A saved town that the text no longer names is not sent.
    expect(marketQuery({ id: "edeka" }, { text: "Hamm", town: "Köln" })).toEqual({ town: "Hamm" });
    expect(marketQuery({ id: "edeka" }, { text: "Hamm, Nordrhein-Westfalen", town: "Köln" })).toBeUndefined();
    expect(marketQuery({ id: "edeka" }, { text: "Dom, KÖLN", town: "Köln" })).toEqual({ town: "Köln" });
    expect(townOfPlace("Köln")).toBe("Köln");
    expect(townOfPlace("Hamm, Nordrhein-Westfalen")).toBeUndefined();
    expect(townOfPlace("Hauptbahnhof, Bahnhofsplatz 1, Köln")).toBeUndefined();
    expect(townOfPlace("Hauptstr. 1")).toBeUndefined();
    expect(townOfPlace("")).toBeUndefined();
    expect(marketQuery({ id: "edeka" }, { text: "Hauptstr. 1, Köln" })).toBeUndefined();
    expect(marketQuery({ id: "edeka" }, { text: "Dom, Köln" })).toBeUndefined();
  });
  it("REWE needs the postcode, EDEKA takes the saved town, else a plain place text", () => {
    expect(marketQuery({ id: "rewe" }, ZIP)).toEqual({ zip: "50667" });
    expect(marketQuery({ id: "edeka" }, ZIP)).toEqual({ zip: "50667" });
    expect(marketQuery({ id: "rewe" }, { text: "Köln" })).toBeUndefined();
    expect(marketQuery({ id: "edeka" }, { text: "Köln" })).toEqual({ town: "Köln" });
    expect(marketQuery({ id: "edeka" }, {})).toBeUndefined();
  });
  it("sends nothing and says `noPostcode` when the chain cannot be asked", async () => {
    const get = vi.fn();
    const rewe = CHAINS.find((c) => c.id === "rewe")!;
    expect(await readMarkets(rewe, { text: "Köln" }, get)).toEqual({ markets: [], error: "noPostcode" });
    expect(get).not.toHaveBeenCalled();
  });
});

describe("REWE and EDEKA are chains of the search", () => {
  it("are listed and named in the notice with their hosts, and others are unchanged", () => {
    expect(RADIUS_CHAINS.map((c) => c.id)).toEqual(CHAINS.map((c) => c.id));
    expect(searchHosts(["rewe", "edeka"])).toEqual([
      { name: "EDEKA", hosts: ["www.edeka.de"] },
      { name: "REWE", hosts: ["www.rewe.de"] },
    ]);
    expect(searchHosts(["penny"]).map((h) => h.name)).toEqual(["Penny"]);
  });
  it("asks each ticked chain once with the postcode, and not an unticked one", async () => {
    const { s, chains } = setup();
    const r = await s.search({ home: HOME, radius: 15, chains: ["rewe", "edeka"], place: ZIP });
    expect(chains.calls.sort()).toEqual([EDEKA_URL, REWE_URL].sort());
    expect(r.reports.filter((x) => x.status === "found").map((x) => [x.id, x.kept])).toEqual([
      ["edeka", 2],
      ["rewe", 3],
    ]);
    const only = setup();
    await only.s.search({ home: HOME, radius: 15, chains: ["penny"], place: ZIP });
    expect(only.chains.calls.filter((u) => u.includes("rewe") || u.includes("edeka"))).toEqual([]);
  });
  it("writes the markets inside the radius, nearest first, as rows with `auto`, with the market's number and position", async () => {
    const { s, merges } = setup();
    const r = await s.search({ home: HOME, radius: 15, chains: ["rewe"], place: ZIP });
    const rows = r.merge!.result.rows.map((x) => x.stop);
    expect(rows.map((x) => x.id)).toEqual(["4300103", "4300102", "4300101"]);
    expect(rows.every((x) => x.chainId === "rewe" && x.use === "auto" && x.lat !== undefined)).toBe(true);
    expect(merges[0].searched).toEqual([]);
  });
  it("keeps only the markets inside the radius, and at most ten per chain", () => {
    const many = Array.from({ length: 14 }, (_, n) => ({
      chain: "rewe" as const,
      id: `43001${String(n).padStart(2, "0")}`,
      label: "x",
      lat: 50.94 + n * 0.01,
      lon: 6.96,
    }));
    const o = buildOutcome(
      HOME,
      12,
      ["rewe"],
      new Map([["rewe", { markets: many, hints: ["postcodeOnly" as const] }]]),
    );
    const rep = o.reports.find((x) => x.id === "rewe")!;
    expect(rep.inRadius).toBe(11);
    expect(rep.kept).toBe(10);
    expect(o.found.map((f) => f.id)).toEqual(many.slice(0, 10).map((m) => m.id));
  });
  it("fewer markets found than rows an earlier search wrote: nothing is removed", async () => {
    const written = [row("rewe", "REWE", "4300199", "auto", 50.95), row("rewe", "REWE", "4300101", "auto", 50.91)];
    const { s, merges } = setup({ known: written, written: ["4300199", "4300101"] });
    const r = await s.search({ home: HOME, radius: 15, chains: ["rewe"], place: ZIP });
    expect(merges[0].searched).toEqual([]);
    expect(r.merge!.result.rows.map((x) => x.stop.id)).toContain("4300199");
    expect(r.merge!.result.counts.removed).toBe(0);
  });
  it("a search that finds no market is `none found`, never `none there`: rows of earlier searches stay", async () => {
    const { s, merges } = setup({ table: { [REWE_URL]: "[]" } });
    const r = await s.search({ home: HOME, radius: 15, chains: ["rewe"], place: ZIP });
    const rep = r.reports.find((x) => x.id === "rewe")!;
    expect(rep).toMatchObject({ status: "none", incomplete: true, hints: ["postcodeOnly"] });
    expect(merges.every((m) => !m.searched.includes("rewe"))).toBe(true);
  });
  it("EDEKA skips what has no offer link and asks by the town of the place when it has no postcode", async () => {
    const { s, chains } = setup({
      table: { "https://www.edeka.de/maerkte/suche/?suchbegriff=K%C3%B6ln": edekaPage(EDEKA) },
    });
    const r = await s.search({ home: HOME, radius: 15, chains: ["edeka"], place: { text: "Köln" } });
    expect(chains.calls).toEqual(["https://www.edeka.de/maerkte/suche/?suchbegriff=K%C3%B6ln"]);
    expect(r.reports[0]).toMatchObject({ id: "edeka", status: "found", kept: 2 });
  });
});

describe("failures are reported per chain like the others", () => {
  it("REWE without a postcode: `noPostcode`, nothing sent, the other chain is read, rows stay", async () => {
    const { s, chains, merges } = setup({
      known: [row("rewe", "REWE", "4300101", "auto", 50.9)],
      table: { "https://www.edeka.de/maerkte/suche/?suchbegriff=K%C3%B6ln": edekaPage(EDEKA) },
    });
    const r = await s.search({ home: HOME, radius: 15, chains: ["rewe", "edeka"], place: { text: "Köln" } });
    expect(r.reports.find((x) => x.id === "rewe")).toMatchObject({ status: "failed", reason: "noPostcode" });
    expect(chains.calls.some((u) => u.includes("rewe.de"))).toBe(false);
    expect(merges[0].failed).toEqual(["rewe"]);
    expect(r.merge!.result.rows.some((x) => x.stop.chainId === "rewe")).toBe(true);
  });
  it("a refusal, a changed page and a missing connection give blocked, changed and offline", async () => {
    const blocked = await setup({ table: { [REWE_URL]: refuse(403), [EDEKA_URL]: refuse(200) } }).s.search({
      home: HOME,
      radius: 15,
      chains: ["rewe", "edeka"],
      place: ZIP,
    });
    expect(blocked.reports.filter((x) => x.status === "failed").map((x) => [x.id, x.reason])).toEqual([
      ["edeka", "changed"],
      ["rewe", "blocked"],
    ]);
    const offline = await setup({ table: { [REWE_URL]: new Error("offline") } }).s.search({
      home: HOME,
      radius: 15,
      chains: ["rewe"],
      place: ZIP,
    });
    expect(offline.reports[0]).toMatchObject({ status: "failed" });
  });
});

describe("rows of the note and the markets found", () => {
  it("a found market with the id of an existing row without position fills only its position and address; a row of the user is never rewritten", async () => {
    const mine = { ...row("rewe", "REWE", "4300102", "yes"), name: "Mein REWE", address: "" };
    const withPos = { ...row("rewe", "REWE", "4300101", "yes", 50.9), name: "Mein anderer", address: "Weg 1" };
    const { s } = setup({ known: [mine, withPos] });
    const r = await s.search({ home: HOME, radius: 15, chains: ["rewe"], place: ZIP });
    const rows = r.merge!.result.rows.map((x) => x.stop);
    const filled = rows.find((x) => x.id === "4300102")!;
    expect(filled).toMatchObject({ name: "Mein REWE", use: "yes" });
    expect(filled.lat).toBeDefined();
    expect(filled.address).toContain("50667");
    expect(rows.find((x) => x.id === "4300101")).toMatchObject({ name: "Mein anderer", address: "Weg 1", lat: 50.9 });
  });
  it("a row is filled only by a market inside the radius (searchFill says `inside`)", () => {
    const known = [row("rewe", "REWE", "4300109", "yes")];
    expect(searchFill({ ...known[0], address: "" })).toBe("inside");
    const market = { chain: "rewe" as const, id: "4300109", label: "x", lat: 51.4, lon: 7.4 };
    const o = buildOutcome(HOME, 15, ["rewe"], new Map([["rewe", { markets: [market] }]]), known);
    expect(o.fill).toEqual([]);
    const near = { ...market, lat: 50.95, lon: 6.97 };
    expect(buildOutcome(HOME, 15, ["rewe"], new Map([["rewe", { markets: [near] }]]), known).found).toHaveLength(1);
  });
  it("the REWE answer of the fixture holds three markets", () => {
    expect(JSON.parse(marketsAnswer())).toHaveLength(3);
  });
});
