// The radius search and the geocoding as a service (#325, ADR 0012 D3, D5): from the typed place to the merge input, with the network only through
// the injected transport and the gate shared with the other services.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));

import type { FetchResponse } from "../src/chains/types";
import { mergeStops } from "../src/stopsMerge";
import type { Stop } from "../src/stops";
import type { ChainId } from "../src/chains/types";
import { RadiusSearcher, type RadiusHost } from "../src/radiusService";
import { RequestGate } from "../src/requestGate";
import { roundedPlace } from "../src/radiusSearch";
import { searchesFor } from "../src/searchState";
import type { Transport } from "../src/priceFetch";
import type { MergeInput } from "../src/stopsMerge";
import { foundRegionsFor } from "../src/searchState";
import { notices } from "./stubs/obsidianFake";
import { townPage, townPayload, type FxStore } from "./chains/lidlPayloadFixtures";
import {
  HOME,
  OVERPASS,
  instantClock,
  lidlSitemap,
  pages,
  photonAddress,
  photonPostcode,
  recorder,
} from "./radiusFixtures";

const ALL = ["aldi-nord", "aldi-sued", "penny", "kaufland", "globus", "fristo", "lidl"] as const;
const OVERPASS_URL = "https://overpass-api.de/*";
const PHOTON_URL = "https://photon.komoot.io/*";
const refuse = (status: number): FetchResponse => ({ status, text: "", headers: {}, bytes: 0 });

function setup(
  over: {
    table?: Record<string, string | FetchResponse | Error>;
    geo?: Record<string, string | FetchResponse | Error>;
    known?: Stop[];
    /** The stops of the plan that come from a section of an earlier beta, not from the table. */
    legacy?: Stop[];
    gate?: RequestGate;
    /** Where the answer per chain is kept (the plan reads it). */
    kept?: { load(): unknown; save(v: unknown): void };
    /** Where the regions of the found stores go (#402). */
    regions?: RadiusHost["regions"];
    /** A merge that could not be written (the Stores note). */
    mergeFails?: boolean;
  } = {},
) {
  const chains = recorder({ ...pages(), ...over.table });
  const geo = recorder({ [OVERPASS_URL]: OVERPASS, [PHOTON_URL]: photonAddress(50.9361, 6.8582), ...over.geo });
  const merges: Omit<MergeInput, "written">[] = [];
  // Requests to different hosts may overlap (Aldi Süd's Overpass query runs beside the chains, #674); one host gets one request at a time.
  const open = new Map<string, number>();
  let overlap = 0;
  let others = 0;
  let openOthers = 0;
  const watch =
    (t: Transport): Transport =>
    async (url) => {
      const host = new URL(url).hostname;
      const now = (open.get(host) ?? 0) + 1;
      open.set(host, now);
      overlap = Math.max(overlap, now);
      // Over all hosts but Overpass the chains stay one after another (#674): at most one request of them in flight.
      const other = host !== "overpass-api.de";
      if (other) others = Math.max(others, ++openOthers);
      try {
        return await t(url);
      } finally {
        open.set(host, (open.get(host) ?? 1) - 1);
        if (other) openOthers--;
      }
    };
  const gate = over.gate ?? new RequestGate();
  const host: RadiusHost = {
    version: "1.2.0",
    enabled: () => true,
    gate,
    clock: instantClock(),
    ...(over.kept ? { searchState: over.kept } : {}),
    ...(over.regions ? { regions: over.regions } : {}),
    transport: watch(chains.transport),
    geoTransport: watch(geo.transport),
    stores: {
      stops: async () => ({
        stops: [
          ...(over.known ?? []).map((stop) => ({ stop, source: "table" as const })),
          ...(over.legacy ?? []).map((stop) => ({ stop, source: "legacy" as const })),
        ],
        invalid: [],
      }),
      mergeSearch: async (input) => {
        merges.push(input);
        if (over.mergeFails) return undefined;
        const existing = (over.known ?? []).map((stop, i) => ({ stop, raw: "", nth: 0, index: i + 1 }));
        return { result: mergeStops(existing, { ...input, written: [] }), reason: "written" };
      },
    },
  };
  return { s: new RadiusSearcher(host), chains, geo, merges, gate, overlap: () => overlap, others: () => others };
}

describe("search", () => {
  beforeEach(() => {
    notices.length = 0;
  });
  it("names a chain whose note cannot take the regions, and still returns the search (#402)", async () => {
    const { s } = setup({ regions: { rememberRegions: async () => "failed" } });
    const r = await s.search({ home: HOME, radius: 15, chains: ["lidl"] });
    expect(r.status).toBe("done");
    expect(notices.join("\n")).toContain("Lidl");
  });
  it("writes no region when the stores could not be merged", async () => {
    let calls = 0;
    const { s } = setup({ mergeFails: true, regions: { rememberRegions: async () => (calls++, "written") } });
    const r = await s.search({ home: HOME, radius: 15, chains: ["lidl"] });
    expect(r.status).toBe("writeFailed");
    expect(calls).toBe(0);
  });
  it("gives a store that is in the table already its region on a second search", async () => {
    const first = setup({ regions: { rememberRegions: async () => "written" } });
    const found =
      (await first.s.search({ home: HOME, radius: 15, chains: ["lidl"] })).merge?.result.rows.map((x) => x.stop) ?? [];
    expect(found.length).toBeGreaterThan(0);
    const calls: string[][] = [];
    const again = setup({
      known: found,
      regions: { rememberRegions: async (_c, entries) => (calls.push(entries.map((e) => e.id)), "written") },
    });
    await again.s.search({ home: HOME, radius: 15, chains: ["lidl"] });
    expect(calls.flat().length).toBeGreaterThan(0);
    expect(calls.flat().every((id) => found.some((f) => f.id === id))).toBe(true);
  });
  it("remembers the region of a Lidl store read for a row without coordinates, also outside the radius (#625)", async () => {
    const calls: string[][] = [];
    const row: Stop = {
      chain: "Lidl",
      chainId: "lidl",
      name: "Lidl Entenhausen",
      address: "Dorfstr. 1, 50999 Entenhausen",
      id: "DE90077",
      use: "yes",
    };
    const { s } = setup({
      known: [row],
      table: {
        "https://www.lidl.de/s/de-DE/filialen/sitemap.xml": lidlSitemap(["koeln", "bergisch-gladbach", "entenhausen"]),
        "https://www.lidl.de/s/de-DE/filialen/entenhausen/": townPage("b9"),
        "https://www.lidl.de/s/de-DE/filialen/entenhausen/_payload.json?_b=b9": townPayload(
          [{ id: "DE90077", zip: "50999", city: "Entenhausen", street: "Dorfstr. 1", lat: 51.4, lon: 7.6 }],
          [],
        ),
      },
      regions: { rememberRegions: async (_c, entries) => (calls.push(entries.map((e) => e.id)), "written") },
    });
    const r = await s.search({ home: HOME, radius: 15, chains: ["lidl"] });
    expect(r.merge?.result.rows.find((x) => x.stop.id === "DE90077")?.stop.lat).toBe(51.4);
    expect(calls.flat()).toContain("DE90077");
  });
  it("reads no own row from a section of an earlier beta, only rows of the table (#625)", async () => {
    const legacy: Stop = {
      chain: "Lidl",
      chainId: "lidl",
      name: "Lidl",
      address: "Dorfstr. 1, 50999 Entenhausen",
      id: "DE90077",
      use: "yes",
    };
    const { s, chains } = setup({
      legacy: [legacy],
      table: {
        "https://www.lidl.de/s/de-DE/filialen/sitemap.xml": lidlSitemap(["koeln", "bergisch-gladbach", "entenhausen"]),
      },
    });
    await s.search({ home: HOME, radius: 15, chains: ["lidl"] });
    expect(chains.calls.some((u) => u.includes("entenhausen"))).toBe(false);
  });
  it("remembers the region of a found Lidl store in Lidl's note, so that the stores page has nothing to say about it (#402)", async () => {
    const calls: { chain: string; entries: { id: string; region: string }[] }[] = [];
    const { s } = setup({
      regions: {
        rememberRegions: async (chain, entries) => {
          calls.push({ chain: chain.id, entries: [...entries] });
          return "written";
        },
      },
    });
    const r = await s.search({ home: HOME, radius: 15, chains: ["lidl"] });
    const added = (r.merge?.result.rows ?? []).map((x) => x.stop.id);
    expect(added.length).toBeGreaterThan(0);
    expect(calls).toHaveLength(1);
    expect(calls[0].chain).toBe("lidl");
    expect(calls[0].entries.map((e) => e.id).sort()).toEqual([...added].sort());
    expect(calls[0].entries.every((e) => /^\d+$/.test(e.region))).toBe(true);
  });
  it("keeps the regions of the found stores on the device, with no prices note to write to (#402)", async () => {
    let value: unknown;
    const kept = { load: () => value, save: (v: unknown) => void (value = v) };
    const { s } = setup({ kept }); // no host for the notes: the device record alone holds them
    const r = await s.search({ home: HOME, radius: 15, chains: ["lidl"] });
    const ids = (r.merge?.result.rows ?? []).map((x) => x.stop.id).sort();
    expect(ids.length).toBeGreaterThan(0);
    const found = foundRegionsFor(value, HOME, 15).lidl ?? [];
    expect(found.map((e) => e.id).sort()).toEqual(ids);
    expect(found.every((e) => /^\d+$/.test(e.region))).toBe(true);
  });
  it("keeps the answer per chain for the plan: failed for Aldi Süd, nothing for a found chain, and a store that throws changes nothing", async () => {
    let value: unknown;
    const kept = { load: () => value, save: (v: unknown) => void (value = v) };
    const { s } = setup({ geo: { [OVERPASS_URL]: refuse(504) }, kept });
    await s.search({ home: HOME, radius: 15, chains: ALL });
    const states = searchesFor(value, roundedPlace(HOME), 15);
    expect(states["aldi-sued"]).toBe("failed");
    expect(states.penny).toBeUndefined();
    const again = setup({
      kept: {
        load: () => value,
        save: () => {
          throw new Error("full");
        },
      },
    });
    await expect(again.s.search({ home: HOME, radius: 15, chains: ALL })).resolves.toMatchObject({ status: "done" });
  });
  it("reads every ticked chain around Köln and reports found, none and the chains that are not searched", async () => {
    const { s, chains, geo, merges, overlap, others } = setup();
    const r = await s.search({ home: HOME, radius: 15, chains: ALL });
    expect(r.status).toBe("done");
    const by = Object.fromEntries(r.reports.map((x) => [x.id, x]));
    expect(by["penny"]).toMatchObject({ status: "found", inRadius: 4, kept: 4, noCoordinates: 1 });
    expect(by["aldi-nord"]).toMatchObject({ status: "none", hints: ["suedHere"] });
    expect(by["aldi-sued"]).toMatchObject({ status: "found", kept: 2 });
    expect(by["kaufland"]).toMatchObject({ status: "found", kept: 2, hints: ["townsOnly"] });
    expect(by["globus"]).toMatchObject({ status: "found", kept: 1 });
    expect(by["fristo"]).toMatchObject({ status: "found", kept: 2 });
    expect(by["lidl"]).toMatchObject({ status: "found", kept: 3, noCoordinates: 1, hints: ["townsOnly"] });
    expect(r.reports.filter((x) => x.status === "notSearchable").map((x) => x.id)).toEqual(["netto", "dm", "rossmann"]);
    // One at a time per host over both fetches of the run, and the requests the ADR names.
    expect(overlap()).toBe(1);
    expect(others()).toBe(1);
    expect(chains.calls).toEqual([
      "https://www.aldi-nord.de/filialen-und-oeffnungszeiten.html",
      "https://www.penny.de/.rest/market",
      "https://www.fristo.de/angebote-maerkte/marktfinder/",
      "https://filiale.kaufland.de/.sitemap.xml",
      "https://filiale.kaufland.de/.klstorebygeo.storeName=DE9101.json",
      "https://filiale.kaufland.de/.klstorebygeo.storeName=DE9102.json",
      "https://www.globus.de/maerkte.php",
      "https://produkte.globus.de/netformic/markets/list",
      "https://www.lidl.de/s/de-DE/filialen/sitemap.xml",
      "https://www.lidl.de/s/de-DE/filialen/koeln/",
      "https://www.lidl.de/s/de-DE/filialen/koeln/_payload.json?_b=b1",
      "https://www.lidl.de/s/de-DE/filialen/bergisch-gladbach/",
      "https://www.lidl.de/s/de-DE/filialen/bergisch-gladbach/_payload.json?_b=b2",
    ]);
    expect(geo.calls).toHaveLength(2);
    expect(r.requests).toBe(15);
    // One merge, with the stores of the searched chains, nothing failed.
    expect(merges).toHaveLength(1);
    expect(merges[0]).toMatchObject({ home: HOME, radius: 15, failed: [] });
    expect([...merges[0].searched].sort()).toEqual([...ALL].sort());
    expect(merges[0].found).toHaveLength(4 + 2 + 2 + 1 + 2 + 3);
    // Every found store passes the stops checks: nothing is dropped (ids of every chain fit their pattern, Fristo's too).
    expect(r.merge!.result.counts).toMatchObject({ added: 14, dropped: 0, ignored: 0 });
  });

  it("a Kaufland in a town that no list knows is missed, and the report says only towns with known coordinates were searched", async () => {
    const { s, chains } = setup();
    const r = await s.search({ home: HOME, radius: 15, chains: ["kaufland"] });
    expect(chains.calls.some((u) => u.includes("DE9104"))).toBe(false);
    expect(r.reports.find((x) => x.id === "kaufland")!.hints).toEqual(["townsOnly"]);
  });

  it("reads the lists of Penny, Aldi Nord and Fristo as a town index for Kaufland when they are not ticked, and writes only Kaufland", async () => {
    const { s, chains, merges } = setup();
    const r = await s.search({ home: HOME, radius: 15, chains: ["kaufland"] });
    expect(chains.calls.filter((u) => /penny|aldi-nord|fristo/.test(u)).length).toBe(3);
    expect(r.reports.filter((x) => x.status !== "notSearchable").map((x) => x.id)).toEqual(["kaufland"]);
    expect(merges[0].found.map((f) => f.chain)).toEqual(["Kaufland", "Kaufland"]);
    expect(merges[0].searched).toEqual(["kaufland"]);
  });

  it("reads nothing it does not need: Penny alone is one request", async () => {
    const { s, chains, geo } = setup();
    await s.search({ home: HOME, radius: 15, chains: ["penny"] });
    expect(chains.calls).toEqual(["https://www.penny.de/.rest/market"]);
    expect(geo.calls).toEqual([]);
  });

  it("a second search with another radius takes the lists from the session; only Overpass is asked again", async () => {
    const { s, chains, geo } = setup();
    await s.search({ home: HOME, radius: 15, chains: ALL });
    const before = [chains.calls.length, geo.calls.length];
    const r = await s.search({ home: HOME, radius: 10, chains: ALL });
    expect(chains.calls.length).toBe(before[0]);
    expect(geo.calls.length).toBe(before[1] + 1);
    expect(r.reports.find((x) => x.id === "penny")!.inRadius).toBe(3);
    expect(r.requests).toBe(1);
  });

  it("Aldi Süd through Overpass is best effort: a failure is that chain's result and its rows stay (failed in the merge)", async () => {
    for (const answer of [
      refuse(504),
      refuse(429),
      new Error("offline"),
      '{"elements":[],"remark":"runtime error: Query timed out in \\"query\\" at line 1 after 46 seconds."}',
    ]) {
      const { s, merges } = setup({ geo: { [OVERPASS_URL]: answer } });
      const r = await s.search({ home: HOME, radius: 15, chains: ALL });
      expect(r.reports.find((x) => x.id === "aldi-sued")).toMatchObject({ status: "failed", kept: 0 });
      expect(r.reports.find((x) => x.id === "aldi-nord")!.hints).toEqual([]);
      expect(merges[0].failed).toEqual(["aldi-sued"]);
      expect(merges[0].searched).not.toContain("aldi-sued");
      expect(r.reports.find((x) => x.id === "penny")!.status).toBe("found");
    }
  });

  it("a refusal of Penny fails Penny; Kaufland, searched with a gap in the index, is cut: incomplete, rows stay, the reason is named", async () => {
    const { s, merges } = setup({ table: { "https://www.penny.de/.rest/market": refuse(403) } });
    const r = await s.search({ home: HOME, radius: 15, chains: ["penny", "kaufland"] });
    expect(r.reports.find((x) => x.id === "penny")).toMatchObject({ status: "failed", reason: "blocked" });
    expect(r.reports.find((x) => x.id === "kaufland")).toMatchObject({
      status: "none",
      hints: ["townsOnly", "indexGaps", "cut"],
      reason: "blocked",
      incomplete: true,
    });
    // Nothing found and nothing searched completely: no write at all, the rows of earlier searches stay.
    expect(merges).toEqual([]);
  });

  it("Kaufland whose index lists all failed is failed, not 'none'", async () => {
    const down = refuse(403);
    const { s } = setup({
      table: {
        "https://www.penny.de/.rest/market": down,
        "https://www.aldi-nord.de/filialen-und-oeffnungszeiten.html": down,
        "https://www.fristo.de/angebote-maerkte/marktfinder/": down,
      },
    });
    const r = await s.search({ home: HOME, radius: 15, chains: ["kaufland"] });
    expect(r.reports.find((x) => x.id === "kaufland")).toMatchObject({ status: "failed", reason: "blocked" });
  });

  it("a list that has changed is failed with `changed`", async () => {
    const { s } = setup({ table: { "https://www.penny.de/.rest/market": "[]" } });
    const r = await s.search({ home: HOME, radius: 15, chains: ["penny"] });
    expect(r.reports[0]).toMatchObject({ status: "failed", reason: "changed" });
  });

  it("Globus: one Photon request per store inside, none for a pin the stops table has, a missing pin is reported and keeps its rows", async () => {
    const known: Stop = {
      chain: "Globus",
      chainId: "globus",
      name: "Globus Rheinstadt",
      address: "",
      lat: 50.93612,
      lng: 6.85823,
      id: "rhe/rheinstadt",
      use: "auto",
    };
    const warm = setup({ known: [known] });
    await warm.s.search({ home: HOME, radius: 15, chains: ["globus"] });
    expect(warm.geo.calls).toEqual([]);

    const cold = setup();
    const r = await cold.s.search({ home: HOME, radius: 15, chains: ["globus"] });
    expect(cold.geo.calls).toHaveLength(1);
    expect(new URL(cold.geo.calls[0]).searchParams.get("q")).toBe("Beispielweg 1, 50859 Köln");
    expect(r.reports.find((x) => x.id === "globus")).toMatchObject({ status: "found", kept: 1 });

    const down = setup({ geo: { [PHOTON_URL]: refuse(429) } });
    const d = await down.s.search({ home: HOME, radius: 15, chains: ["globus"] });
    expect(d.reports.find((x) => x.id === "globus")).toMatchObject({
      status: "none",
      pinsMissing: 1,
      hints: ["pinsMissing", "cut"],
    });
    expect(down.merges[0]?.searched ?? []).not.toContain("globus");
  });

  it("Globus with all three index lists refused is failed, not 'none' (no centroid could be made); with one list gone it is cut and incomplete", async () => {
    const blocked = {
      "https://www.penny.de/.rest/market": refuse(403),
      "https://www.aldi-nord.de/filialen-und-oeffnungszeiten.html": refuse(403),
    };
    const all = setup({ table: { ...blocked, "https://www.fristo.de/angebote-maerkte/marktfinder/": refuse(403) } });
    const r = await all.s.search({ home: HOME, radius: 15, chains: ["globus"] });
    expect(r.reports.find((x) => x.id === "globus")).toMatchObject({ status: "failed", reason: "blocked" });
    expect(all.merges[0]?.searched ?? []).not.toContain("globus");
    expect(all.merges[0]?.failed ?? ["globus"]).toContain("globus");

    const some = setup({ table: blocked });
    const p = await some.s.search({ home: HOME, radius: 15, chains: ["globus"] });
    const g = p.reports.find((x) => x.id === "globus")!;
    expect(g.incomplete).toBe(true);
    expect(g.hints).toContain("indexGaps");
    expect(g.reason).toBe("blocked");
    expect(some.merges[0]?.searched ?? []).not.toContain("globus");
  });

  it("a slow Overpass (a timeout) ends only the Aldi Süd search; the Photon pins of Globus still work", async () => {
    const timers: (() => void)[] = [];
    const waits: number[] = [];
    const clock = {
      ...instantClock(),
      after: (ms: number, fn: () => void) => {
        waits.push(ms);
        timers.push(fn);
        return () => undefined;
      },
    };
    const photon = recorder({ [PHOTON_URL]: photonAddress(50.9361, 6.8582) });
    const { s } = setup();
    const host = (s as unknown as { host: RadiusHost }).host;
    host.clock = clock;
    host.geoTransport = async (url) => {
      if (url.includes("overpass")) {
        // Never answers; the timeout of the request fires on the next turn.
        setTimeout(() => timers.splice(0).forEach((fire) => fire()), 0);
        return new Promise<FetchResponse>(() => undefined);
      }
      return photon.transport(url);
    };
    const r = await s.search({ home: HOME, radius: 15, chains: ["aldi-sued", "globus"] });
    expect(r.reports.find((x) => x.id === "aldi-sued")).toMatchObject({ status: "failed", reason: "timeout" });
    expect(r.reports.find((x) => x.id === "globus")).toMatchObject({ status: "found", kept: 1 });
    expect(photon.calls).toHaveLength(1);
    // The one Overpass request may wait a minute (#660); the request to Photon keeps the client's 30 s.
    expect(waits).toContain(60_000);
    expect(waits).toContain(30_000);
  });

  it("Aldi Süd is asked beside the other chains, not after them: a wait for Overpass overlaps their reading and holds back none (#674)", async () => {
    const { s, chains: pages, geo, overlap, others } = setup();
    const host = (s as unknown as { host: RadiusHost }).host;
    const geoTransport = host.geoTransport!;
    let chainCallsAtOverpass = -1;
    let release: () => void = () => undefined;
    const answered = new Promise<void>((r) => (release = r));
    host.geoTransport = async (url) => {
      if (!url.includes("overpass")) return geoTransport(url);
      chainCallsAtOverpass = pages.calls.length;
      // Fails instead of hanging when the step of Aldi Süd never comes.
      await Promise.race([answered, new Promise((_, no) => setTimeout(() => no(new Error("no step")), 2000))]);
      return geoTransport(url);
    };
    const steps: string[] = [];
    const run = s.search({ home: HOME, radius: 15, chains: ["aldi-sued", "penny", "aldi-nord"] }, (id) => {
      steps.push(id);
      // The progress names Aldi Süd only when it is the one still awaited: the other chains are read by then.
      if (id === "aldi-sued") release();
    });
    const r = await run;
    expect(chainCallsAtOverpass).toBeLessThan(pages.calls.length);
    expect(steps).toEqual(["aldi-nord", "penny", "aldi-sued"]);
    expect(geo.calls.filter((u) => u.includes("overpass"))).toHaveLength(1);
    expect(others()).toBe(1);
    expect(overlap()).toBe(1);
    expect(r.reports.find((x) => x.id === "aldi-sued")).toMatchObject({ status: "found" });
    expect(r.reports.find((x) => x.id === "penny")).toMatchObject({ status: "found" });
  });

  it("a failed Overpass does not stop the other chains, and a cancel while the others are still read ends the whole run (#674)", async () => {
    const failed = setup({ geo: { [OVERPASS_URL]: refuse(502) } });
    const r = await failed.s.search({ home: HOME, radius: 15, chains: ["aldi-sued", "penny"] });
    expect(r.reports.find((x) => x.id === "aldi-sued")).toMatchObject({ status: "failed" });
    expect(r.reports.find((x) => x.id === "penny")).toMatchObject({ status: "found" });
    // The user's cancel arrives with Overpass's request, before penny is read: not "only Aldi Süd left", so nothing is kept.
    const early = setup();
    const host = (early.s as unknown as { host: RadiusHost }).host;
    const geoTransport = host.geoTransport!;
    host.geoTransport = async (url) => {
      if (url.includes("overpass")) early.s.cancelByUser();
      return geoTransport(url);
    };
    const c = await early.s.search({ home: HOME, radius: 15, chains: ["aldi-sued", "penny"] });
    expect(c.status).toBe("cancelled");
    expect(early.merges).toHaveLength(0);
  });

  it("Globus asks Photon for at most five stores", async () => {
    const many = Array.from({ length: 8 }, (_, i) => ({
      slug: `ort${i}`,
      name: `Ort ${i}`,
      street: `Weg ${i}`,
      zip: "50859",
      town: "Köln",
    }));
    const codes = many.map((m, i): [string, string] => [`o${String.fromCharCode(97 + i)}x`, m.slug]);
    const { storeList, marketsPage } = await import("./chains/globusFixtures");
    const { s, geo } = setup({
      table: {
        "https://produkte.globus.de/netformic/markets/list": storeList(many),
        "https://www.globus.de/maerkte.php": marketsPage(codes),
      },
    });
    const r = await s.search({ home: HOME, radius: 15, chains: ["globus"] });
    expect(geo.calls).toHaveLength(5);
    expect(r.reports.find((x) => x.id === "globus")).toMatchObject({ kept: 5, pinsMissing: 3 });
  });

  it("Globus: a store far away that no centroid can place is counted apart, it is no missing pin and cuts nothing", async () => {
    const { storeList, marketsPage } = await import("./chains/globusFixtures");
    const stores = [
      { slug: "nah", name: "Nah", street: "Beispielweg 1", zip: "50859", town: "Köln" },
      { slug: "fern", name: "Fern", street: "Weitweg 9", zip: "99999", town: "Weitweg" },
    ];
    const { s, geo, merges } = setup({
      table: {
        "https://produkte.globus.de/netformic/markets/list": storeList(stores),
        "https://www.globus.de/maerkte.php": marketsPage([
          ["nah", "nah"],
          ["fer", "fern"],
        ]),
      },
    });
    const r = await s.search({ home: HOME, radius: 15, chains: ["globus"] });
    expect(geo.calls).toHaveLength(1);
    const g = r.reports.find((x) => x.id === "globus")!;
    expect(g).toMatchObject({ status: "found", kept: 1, unplaced: 1, incomplete: false });
    expect(g.pinsMissing).toBeUndefined();
    expect(g.hints).toEqual([]);
    expect(merges[0]?.searched).toContain("globus");
  });

  it("is busy while another service holds the gate: nothing is sent, nothing is written", async () => {
    const gate = new RequestGate();
    const release = gate.acquire("fetch")!;
    const { s, chains, geo, merges } = setup({ gate });
    expect((await s.search({ home: HOME, radius: 15, chains: ALL })).status).toBe("busy");
    expect(chains.calls.length + geo.calls.length + merges.length).toBe(0);
    release();
    expect((await s.search({ home: HOME, radius: 15, chains: ["penny"] })).status).toBe("done");
    expect(gate.held()).toBeNull();
  });

  it("holds the gate while it runs and lets go afterwards, also after a failure", async () => {
    const { s, gate } = setup({ table: { "https://www.penny.de/.rest/market": new Error("offline") } });
    const p = s.search({ home: HOME, radius: 15, chains: ["penny"] });
    expect(gate.held()).toBe("search");
    await p;
    expect(gate.held()).toBeNull();
  });

  it("a cancel while the Kaufland store files are read stops the whole run: no request to Globus or Lidl afterwards", async () => {
    const { s, merges } = setup();
    const rec = recorder(pages());
    const host = (s as unknown as { host: RadiusHost }).host;
    host.transport = async (url) => {
      if (url.includes("klstorebygeo")) s.cancel();
      return rec.transport(url);
    };
    const steps: string[] = [];
    const r = await s.search({ home: HOME, radius: 15, chains: ["kaufland", "globus", "lidl"] }, (id) =>
      steps.push(id),
    );
    expect(r.status).toBe("cancelled");
    expect(r.reports.find((x) => x.id === "kaufland")).toMatchObject({ status: "failed", reason: "cancelled" });
    expect(steps).toEqual(["kaufland"]);
    expect(rec.calls.some((u) => u.includes("klstorebygeo"))).toBe(true);
    expect(rec.calls.filter((u) => u.includes("globus.de") || u.includes("lidl.de"))).toEqual([]);
    expect(merges).toHaveLength(0);
  });

  it("a cancel ends the run and nothing is written", async () => {
    const { s, merges } = setup();
    const cancelling = recorder({ "*": "[]" });
    const host = (s as unknown as { host: RadiusHost }).host;
    host.transport = async (url) => {
      s.cancel();
      return cancelling.transport(url);
    };
    const r = await s.search({ home: HOME, radius: 15, chains: ["penny", "kaufland"] });
    expect(r.status).toBe("cancelled");
    expect(merges).toHaveLength(0);
    // The next run starts again.
    host.transport = recorder(pages()).transport;
    expect((await s.search({ home: HOME, radius: 15, chains: ["penny"] })).status).toBe("done");
  });

  /** A search of penny and Aldi Süd whose Overpass call runs `during` first, once the other chains are read (the wait for Overpass is the slow end, #674); the answer is the usual one. */
  const aldiWait = async (
    during: (s: RadiusSearcher, host: RadiusHost) => void,
    chains: ChainId[] = ["aldi-sued", "penny"],
  ) => {
    const { s, merges } = setup();
    const host = (s as unknown as { host: RadiusHost }).host;
    const geo = host.geoTransport!;
    let only: () => void = () => undefined;
    const onlyAldiSued = new Promise<void>((r) => (only = r));
    host.geoTransport = async (url) => {
      if (url.includes("overpass")) {
        // The server is busy: the answer waits until the progress says that only Aldi Süd is still awaited (the other chains are read by then).
        await Promise.race([onlyAldiSued, new Promise((_, no) => setTimeout(() => no(new Error("no step")), 2000))]);
        during(s, host);
      }
      return geo(url);
    };
    const r = await s.search({ home: HOME, radius: 15, chains }, (id) => id === "aldi-sued" && only());
    return { r, merges };
  };

  it("the user's cancel while only Aldi Süd is still read keeps what the other chains found: they are merged, Aldi Süd is reported as cancelled and changes nothing (#660)", async () => {
    const { r, merges } = await aldiWait((s) => s.cancelByUser());
    expect(r.status).toBe("done");
    expect(r.reports.find((x) => x.id === "penny")).toMatchObject({ status: "found" });
    expect(merges[0].found.map((m) => m.chain)).toContain("Penny");
    expect(r.reports.find((x) => x.id === "aldi-sued")).toMatchObject({ status: "failed", reason: "cancelled" });
    expect(merges).toHaveLength(1);
    expect(merges[0].failed).toEqual(["aldi-sued"]);
    expect(merges[0].searched).not.toContain("aldi-sued");
    expect(merges[0].found.length).toBeGreaterThan(0);
  });

  it("unloading the plugin during the Aldi Süd wait writes nothing", async () => {
    const { r, merges } = await aldiWait((s) => s.cancel());
    expect(r.status).toBe("cancelled");
    expect(merges).toHaveLength(0);
  });

  it("switching the price comparison off during the Aldi Süd wait writes nothing, even after the user's cancel", async () => {
    const off = await aldiWait((_s, host) => {
      host.enabled = () => false;
    });
    expect(off.merges).toHaveLength(0);
    expect(off.r.status).toBe("cancelled");
    const both = await aldiWait((s, host) => {
      host.enabled = () => false;
      s.cancelByUser();
    });
    expect(both.merges).toHaveLength(0);
    expect(both.r.status).toBe("cancelled");
  });

  it("a hard stop after the user's cancel wins: nothing is written", async () => {
    const { r, merges } = await aldiWait((s) => {
      s.cancelByUser();
      s.cancel();
    });
    expect(r.status).toBe("cancelled");
    expect(merges).toHaveLength(0);
  });

  it("switching off ends the run with the hard stop: nothing is written even while enabled() still says on, also when the user's cancel comes after it", async () => {
    const hard = await aldiWait((s) => s.cancel());
    expect(hard.r.status).toBe("cancelled");
    expect(hard.merges).toHaveLength(0);
    const after = await aldiWait((s) => {
      s.cancel();
      s.cancelByUser();
    });
    expect(after.r.status).toBe("cancelled");
    expect(after.merges).toHaveLength(0);
  });

  it("a second tap on the user's cancel stays a user cancel: the other chains are still kept", async () => {
    const { r, merges } = await aldiWait((s) => {
      s.cancelByUser();
      s.cancelByUser();
    });
    expect(r.status).toBe("done");
    expect(merges).toHaveLength(1);
    expect(r.reports.find((x) => x.id === "aldi-sued")).toMatchObject({ status: "failed", reason: "cancelled" });
  });

  it("remembers nothing when it was switched off before the search ended", async () => {
    const { s } = setup();
    const host = (s as unknown as { host: RadiusHost }).host;
    const saved: unknown[] = [];
    host.searchState = { load: () => undefined, save: (v: unknown) => void saved.push(v) };
    const geo = host.geoTransport!;
    host.geoTransport = async (url) => {
      if (url.includes("overpass")) host.enabled = () => false;
      return geo(url);
    };
    const r = await s.search({ home: HOME, radius: 15, chains: ["aldi-sued", "penny"] });
    expect(r.status).toBe("cancelled");
    expect(saved).toEqual([]);
  });

  it("the user's cancel that lands after every chain was read counts as done: everything is merged, Aldi Süd too (#660)", async () => {
    const { s, merges } = setup();
    const host = (s as unknown as { host: RadiusHost }).host;
    const geo = host.geoTransport!;
    // The cancel comes while the answer of Overpass is read, that is after the request ended and before the run returns. The answer is read by the
    // session share's check first and by the parser second; the cancel waits for the second reader, so it does not matter which one it is.
    host.geoTransport = async (url) => {
      const res = await geo(url);
      if (!url.includes("overpass")) return res;
      let readers = 0;
      return {
        ...res,
        get text() {
          if (++readers === 2) s.cancelByUser();
          return res.text;
        },
      };
    };
    const r = await s.search({ home: HOME, radius: 15, chains: ["aldi-sued", "penny"] });
    expect(r.status).toBe("done");
    expect(r.reports.find((x) => x.id === "aldi-sued")).toMatchObject({ status: "found" });
    expect(merges).toHaveLength(1);
    expect(merges[0].failed).toEqual([]);
  });

  it("a cancel that comes with Aldi Süd as the only chain is a plain cancel", async () => {
    const { s, merges } = setup();
    const host = (s as unknown as { host: RadiusHost }).host;
    const geo = host.geoTransport!;
    host.geoTransport = async (url) => {
      s.cancelByUser();
      return geo(url);
    };
    expect((await s.search({ home: HOME, radius: 15, chains: ["aldi-sued"] })).status).toBe("cancelled");
    expect(merges).toHaveLength(0);
  });

  it("refuses a place outside Germany or a radius that is no number without a request", async () => {
    const { s, chains, geo } = setup();
    for (const req of [
      { home: { lat: 48.85, lng: 2.35 }, radius: 15 },
      { home: { lat: NaN, lng: NaN }, radius: 15 },
      { home: HOME, radius: 0 },
      { home: HOME, radius: NaN },
      { home: HOME, radius: 400 },
    ])
      expect((await s.search({ ...req, chains: ALL })).status).toBe("invalid");
    expect(chains.calls.length + geo.calls.length).toBe(0);
  });

  it("sends the place rounded to 2 decimals to Overpass and nothing of it to the chains", async () => {
    const { s, chains, geo } = setup();
    await s.search({ home: { lat: 50.941234, lng: 6.958765 }, radius: 15, chains: ["aldi-sued"] });
    expect(decodeURIComponent(geo.calls[0])).toContain("(around:15000,50.94,6.96)");
    expect(chains.calls).toEqual([]);
  });

  it("writes nothing when no chain was ticked", async () => {
    const { s, merges } = setup();
    const r = await s.search({ home: HOME, radius: 15, chains: [] });
    expect(r.status).toBe("done");
    expect(merges).toHaveLength(0);
    expect(r.reports.map((x) => x.status)).toEqual(Array(3).fill("notSearchable"));
  });

  it("says the write failed when the note could not be changed", async () => {
    const { s } = setup();
    (s as unknown as { host: RadiusHost }).host.stores.mergeSearch = async () => undefined;
    expect((await s.search({ home: HOME, radius: 15, chains: ["penny"] })).status).toBe("writeFailed");
  });

  it("reports each chain's step as it is read, in the order of the chain list; Aldi Süd only while it is the one awaited (#674)", async () => {
    const { s } = setup();
    const host = (s as unknown as { host: RadiusHost }).host;
    const { transport, geoTransport } = host;
    let overpassDone: () => void = () => undefined;
    const done = new Promise<void>((r) => (overpassDone = r));
    // Overpass is answered first: no chain's request is answered before it is.
    host.geoTransport = async (url) => {
      const res = await geoTransport!(url);
      if (url.includes("overpass")) overpassDone();
      return res;
    };
    host.transport = async (url) => {
      await Promise.race([done, new Promise((_, no) => setTimeout(() => no(new Error("no answer")), 2000))]);
      return transport!(url);
    };
    const steps: string[] = [];
    await s.search({ home: HOME, radius: 15, chains: [...ALL].reverse() }, (id) => steps.push(id));
    // Aldi Süd is done before the others are and is not named; the order of the others is the chain list's.
    expect(steps).toEqual(["aldi-nord", "penny", "kaufland", "globus", "fristo", "lidl"]);
  });

  it("an Overpass answer that came while the others were read, then a cancel during the last chain: cancelled, nothing written (#674)", async () => {
    const { s, merges } = setup();
    const host = (s as unknown as { host: RadiusHost }).host;
    const { transport, geoTransport } = host;
    let overpassDone: () => void = () => undefined;
    const done = new Promise<void>((r) => (overpassDone = r));
    host.geoTransport = async (url) => {
      const res = await geoTransport!(url);
      if (url.includes("overpass")) overpassDone();
      return res;
    };
    host.transport = async (url) => {
      await Promise.race([done, new Promise((_, no) => setTimeout(() => no(new Error("no answer")), 2000))]);
      // Penny is the last chain read here.
      if (url.includes("penny.de")) s.cancelByUser();
      return transport!(url);
    };
    const r = await s.search({ home: HOME, radius: 15, chains: ["aldi-sued", "penny"] });
    expect(r.status).toBe("cancelled");
    expect(merges).toHaveLength(0);
  });

  it("another radius after an early cancel is another request: it waits for the running one, then asks (#674)", async () => {
    const { s } = setup();
    const host = (s as unknown as { host: RadiusHost }).host;
    const geoTransport = host.geoTransport!;
    const log: string[] = [];
    let answer: () => void = () => undefined;
    const late = new Promise<void>((r) => (answer = r));
    host.geoTransport = async (url) => {
      if (!url.includes("overpass")) return geoTransport(url);
      const radius = url.includes("around%3A15000") ? "15" : "20";
      log.push(`start ${radius}`);
      // The user cancels at once, with the request on its way.
      if (radius === "15") s.cancelByUser();
      if (radius === "15") await late;
      const res = await geoTransport(url);
      log.push(`end ${radius}`);
      return res;
    };
    const first = await s.search({ home: HOME, radius: 15, chains: ["aldi-sued", "penny"] });
    expect(first.status).toBe("cancelled");
    const second = s.search({ home: HOME, radius: 20, chains: ["aldi-sued"] });
    await new Promise((r) => setTimeout(r, 20));
    expect(log).toEqual(["start 15"]);
    answer();
    await second;
    expect(log).toEqual(["start 15", "end 15", "start 20", "end 20"]);
  });

  it("an early cancel leaves the Overpass request running; a new search at the same place takes it over: one request in all (#674)", async () => {
    const { s, geo } = setup();
    const host = (s as unknown as { host: RadiusHost }).host;
    const geoTransport = host.geoTransport!;
    let answer: () => void = () => undefined;
    const late = new Promise<void>((r) => (answer = r));
    host.geoTransport = async (url) => {
      if (!url.includes("overpass")) return geoTransport(url);
      // The user cancels at once, with the request on its way.
      s.cancelByUser();
      await late;
      return geoTransport(url);
    };
    const first = s.search({ home: HOME, radius: 15, chains: ["aldi-sued", "penny"] });
    expect((await first).status).toBe("cancelled");
    const second = s.search({ home: HOME, radius: 15, chains: ["aldi-sued"] });
    answer();
    const r = await second;
    expect(r.reports.find((x) => x.id === "aldi-sued")).toMatchObject({ status: "found" });
    expect(geo.calls.filter((u) => u.includes("overpass"))).toHaveLength(1);
  });

  describe("Lidl", () => {
    it("reads the town pages of the nearest towns of the index that have a page of their own, at most three, and says so", async () => {
      const { s, chains } = setup({
        table: {
          "https://www.lidl.de/s/de-DE/filialen/sitemap.xml": lidlSitemap([
            "koeln",
            "bergisch-gladbach",
            "beispielhausen",
            "probenau",
          ]),
          "https://www.lidl.de/s/de-DE/filialen/beispielhausen/": townPage("b3"),
          "https://www.lidl.de/s/de-DE/filialen/beispielhausen/_payload.json?_b=b3": townPayload(
            [{ id: "DE90021", zip: "50667", city: "Beispielhausen", lat: 50.94, lon: 6.96 }],
            [],
          ),
        },
      });
      const r = await s.search({ home: HOME, radius: 15, chains: ["lidl"] });
      const lidl = chains.calls.filter((u) => u.includes("lidl.de") && !u.includes("sitemap"));
      expect(lidl.filter((u) => u.endsWith("/")).map((u) => u.split("/").at(-2))).toEqual([
        "beispielhausen",
        "koeln",
        "probenau",
      ]);
      expect(r.reports.find((x) => x.id === "lidl")).toMatchObject({
        status: "found",
        kept: 3,
        hints: ["townsOnly", "capped"],
      });
    });

    it("finds the store of a town that has only a street page in the sitemap (#618)", async () => {
      const street = "https://www.lidl.de/s/de-DE/filialen/beispielhausen/hauptweg-1/";
      const loc = (u: string): string => `<url><loc>${u}</loc></url>`;
      const { s } = setup({
        table: {
          "https://www.lidl.de/s/de-DE/filialen/sitemap.xml": `<urlset>${loc("https://www.lidl.de/s/de-DE/filialen/koeln/")}${loc(street)}</urlset>`,
          [street]: townPage("b4"),
          [`${street}_payload.json?_b=b4`]: townPayload(
            [{ id: "DE90031", zip: "50667", city: "Beispielhausen", lat: 50.94, lon: 6.96 }],
            [],
          ),
        },
      });
      const r = await s.search({ home: HOME, radius: 15, chains: ["lidl"] });
      expect(r.reports.find((x) => x.id === "lidl")?.kept).toBeGreaterThanOrEqual(1);
      expect(r.merge?.result.rows.some((x) => x.stop.id === "DE90031")).toBe(true);
    });

    it("counts the budget in pages: a street-only town with two streets takes two of the three, the next town one, and the search says it is capped (#618)", async () => {
      const base = "https://www.lidl.de/s/de-DE/filialen";
      const loc = (u: string): string => `<url><loc>${base}/${u}</loc></url>`;
      const payload = (id: string): string =>
        townPayload([{ id, zip: "50667", city: "Koeln", lat: 50.94, lon: 6.96 }], []);
      const { s, chains } = setup({
        table: {
          [`${base}/sitemap.xml`]: `<urlset>${["koeln/a-1/", "koeln/b-2/", "bergisch-gladbach/c-3/", "bergisch-gladbach/d-4/"].map(loc).join("")}</urlset>`,
          [`${base}/koeln/a-1/`]: townPage("k1"),
          [`${base}/koeln/a-1/_payload.json?_b=k1`]: payload("DE90041"),
          [`${base}/koeln/b-2/`]: townPage("k2"),
          [`${base}/koeln/b-2/_payload.json?_b=k2`]: payload("DE90042"),
          [`${base}/bergisch-gladbach/c-3/`]: townPage("k3"),
          [`${base}/bergisch-gladbach/c-3/_payload.json?_b=k3`]: payload("DE90043"),
        },
      });
      const r = await s.search({ home: HOME, radius: 15, chains: ["lidl"] });
      const pages = chains.calls.filter((u) => u.includes("lidl.de") && u.endsWith("/") && !u.endsWith("filialen/"));
      expect(pages).toHaveLength(3);
      expect(r.reports.find((x) => x.id === "lidl")).toMatchObject({ kept: 3, hints: ["townsOnly", "capped"] });
    });

    const base618 = "https://www.lidl.de/s/de-DE/filialen";
    const loc618 = (u: string): string => `<url><loc>${base618}/${u}</loc></url>`;
    const one = (id: string, lat?: number): FxStore => ({
      id,
      zip: "50667",
      city: "Koeln",
      ...(lat !== undefined ? { lat, lon: 6.96 } : {}),
    });

    it("keeps the coordinates of a store that a town read first lists without them and a street page brings with them (#618)", async () => {
      const calls: string[] = [];
      const { s, chains } = setup({
        table: {
          [`${base618}/sitemap.xml`]: `<urlset>${["koeln/", "bergisch-gladbach/c-3/"].map(loc618).join("")}</urlset>`,
          [`${base618}/koeln/`]: townPage("k1"),
          [`${base618}/koeln/_payload.json?_b=k1`]: townPayload([one("DE90051", 50.94)], [one("DE90052")]),
          [`${base618}/bergisch-gladbach/c-3/`]: townPage("k3"),
          [`${base618}/bergisch-gladbach/c-3/_payload.json?_b=k3`]: townPayload([one("DE90052", 50.95)], []),
        },
      });
      const r = await s.search({ home: HOME, radius: 15, chains: ["lidl"] });
      calls.push(...chains.calls.filter((u) => u.includes("filialen/")));
      expect(calls.findIndex((u) => u.endsWith("koeln/"))).toBeLessThan(calls.findIndex((u) => u.endsWith("c-3/")));
      expect(r.merge?.result.rows.map((x) => x.stop.id).sort()).toEqual(["DE90051", "DE90052"]);
    });

    it("reads the street page a first search had to leave out when the town is searched again (a cut town is not cached as read) (#618)", async () => {
      const { s, chains } = setup({
        table: {
          [`${base618}/sitemap.xml`]: `<urlset>${["koeln/a-1/", "koeln/b-2/", "bergisch-gladbach/c-3/", "bergisch-gladbach/d-4/"].map(loc618).join("")}</urlset>`,
          [`${base618}/koeln/a-1/`]: townPage("k1"),
          [`${base618}/koeln/a-1/_payload.json?_b=k1`]: townPayload([one("DE90061", 50.94)]),
          [`${base618}/koeln/b-2/`]: townPage("k2"),
          [`${base618}/koeln/b-2/_payload.json?_b=k2`]: townPayload([one("DE90062", 50.94)]),
          [`${base618}/bergisch-gladbach/c-3/`]: townPage("k3"),
          [`${base618}/bergisch-gladbach/c-3/_payload.json?_b=k3`]: townPayload([one("DE90063", 50.94)]),
          [`${base618}/bergisch-gladbach/d-4/`]: townPage("k4"),
          [`${base618}/bergisch-gladbach/d-4/_payload.json?_b=k4`]: townPayload([one("DE90064", 50.94)]),
        },
      });
      await s.search({ home: HOME, radius: 15, chains: ["lidl"] });
      expect(chains.calls.some((u) => u.includes("/d-4/"))).toBe(false);
      // A second search has the same budget: the cached koeln costs its two pages again, so bergisch-gladbach is cut again, but its
      // first page is read again too (a cut town is not remembered), never taken as a whole from the cache.
      const before = chains.calls.filter((u) => u.includes("/c-3/")).length;
      await s.search({ home: HOME, radius: 15, chains: ["lidl"] });
      expect(chains.calls.filter((u) => u.includes("/c-3/")).length).toBeGreaterThan(before);
    });

    it("never guesses a town page by a prefix: Hamm has no page of its own, so none is read for it", async () => {
      const { s, chains } = setup({
        table: {
          "https://www.lidl.de/s/de-DE/filialen/sitemap.xml": lidlSitemap(["hamm-sieg", "hammelburg"]),
          "https://www.penny.de/.rest/market":
            '[{"wwIdent":"100001","sellingRegion":"99Z-01-01","zipCode":"59063","city":"Hamm","latitude":"51.68","longitude":"7.82"}]',
        },
      });
      const r = await s.search({ home: { lat: 51.68, lng: 7.82 }, radius: 15, chains: ["lidl"] });
      expect(chains.calls.filter((u) => u.includes("lidl.de"))).toEqual([
        "https://www.lidl.de/s/de-DE/filialen/sitemap.xml",
      ]);
      expect(r.reports.find((x) => x.id === "lidl")).toMatchObject({ status: "none", hints: ["townsOnly"] });
    });

    it("says when the radius is larger than the area the town data covers", async () => {
      const { s } = setup();
      const wide = await s.search({ home: HOME, radius: 30, chains: ["lidl"] });
      expect(wide.reports.find((x) => x.id === "lidl")!.hints).toContain("reach");
      const narrow = await s.search({ home: HOME, radius: 20, chains: ["lidl"] });
      expect(narrow.reports.find((x) => x.id === "lidl")!.hints).not.toContain("reach");
    });

    it("takes the town data from the session on a second search", async () => {
      const { s, chains } = setup();
      await s.search({ home: HOME, radius: 15, chains: ["lidl"] });
      const before = chains.calls.length;
      await s.search({ home: HOME, radius: 10, chains: ["lidl"] });
      expect(chains.calls.length).toBe(before);
    });

    it("a town page that is gone is skipped, a payload that changed fails the chain, a refusal fails it with its reason", async () => {
      const gone = setup({ table: { "https://www.lidl.de/s/de-DE/filialen/koeln/": refuse(404) } });
      const g = await gone.s.search({ home: HOME, radius: 15, chains: ["lidl"] });
      expect(g.reports.find((x) => x.id === "lidl")).toMatchObject({ status: "found", kept: 1 });
      const changed = setup({
        table: { "https://www.lidl.de/s/de-DE/filialen/koeln/_payload.json?_b=b1": "not a payload" },
      });
      expect(
        (await changed.s.search({ home: HOME, radius: 15, chains: ["lidl"] })).reports.find((x) => x.id === "lidl"),
      ).toMatchObject({ status: "failed", reason: "changed" });
      const blocked = setup({ table: { "https://www.lidl.de/s/de-DE/filialen/sitemap.xml": refuse(403) } });
      expect(
        (await blocked.s.search({ home: HOME, radius: 15, chains: ["lidl"] })).reports.find((x) => x.id === "lidl"),
      ).toMatchObject({ status: "failed", reason: "blocked" });
    });
  });
});

describe("geocode", () => {
  it("gives the candidates of the typed place from one Photon request", async () => {
    const { s, geo } = setup({ geo: { [PHOTON_URL]: photonPostcode("50667", "Köln", 50.93864, 6.95503) } });
    const r = await s.geocode("50667 Köln");
    expect(r).toMatchObject({
      status: "found",
      candidates: [{ label: "50667 Köln, Nordrhein-Westfalen", lat: 50.94, lng: 6.96 }],
    });
    expect(geo.calls).toHaveLength(1);
    expect(r.offline).toBeUndefined();
  });
  it("says none for an unknown place", async () => {
    const { s } = setup({ geo: { [PHOTON_URL]: '{"type":"FeatureCollection","features":[]}' } });
    expect((await s.geocode("99999 Nirgendwo")).status).toBe("none");
  });
  it("without Photon it takes the postcode centroid of the lists read in this session, and fails without one", async () => {
    const { s } = setup({ geo: { [PHOTON_URL]: refuse(503) } });
    const cold = await s.geocode("50667");
    expect(cold).toMatchObject({ status: "failed", reason: "blocked", candidates: [] });
    await s.search({ home: HOME, radius: 15, chains: ["penny"] });
    const warm = await s.geocode("50667 Köln");
    expect(warm).toMatchObject({
      status: "found",
      offline: true,
      reason: "blocked",
      candidates: [{ lat: 50.94, lng: 6.96, postcode: "50667" }],
    });
    expect((await s.geocode("Köln")).status).toBe("failed");
  });
  it("an answer that is not Photon's is a failure with the fallback, never a place", async () => {
    const { s } = setup({ geo: { [PHOTON_URL]: "<html>Welcome</html>" } });
    expect(await s.geocode("50667")).toMatchObject({ status: "failed", reason: "changed" });
  });
  it("is busy while another service holds the gate and never runs next to a fetch", async () => {
    const gate = new RequestGate();
    gate.acquire("fetch");
    const { s, geo } = setup({ gate });
    expect((await s.geocode("50667")).status).toBe("busy");
    expect(geo.calls).toEqual([]);
  });
  it("lets go of the gate afterwards", async () => {
    const { s, gate } = setup();
    await s.geocode("50667");
    expect(gate.held()).toBeNull();
  });
});
