// `pnpm e2e:radius`: the radius search service against the live sites, with the repo's code bundled for node (no Obsidian: `requestUrl` is a
// thin shim over `fetch` that sends Obsidian-like defaults and the headers the code passes). Geocodes a place with Photon, then runs the radius
// search for all chains and prints the counts per chain, the Photon and Overpass results, the requests, the bytes and the timings. The stops table
// is not written (a stand-in note host collects the merge input and runs the real merge on an empty table). With COVERAGE=1 it also measures how
// many Kaufland stores the town index of Penny, Aldi Nord and Fristo reaches (by name over the whole sitemap, and by ground truth for a random
// sample of SAMPLE store files, default 60, one request every 1.5 s). Env: PLACE (default "50667 Köln"), RADIUS (default 15), CHAINS (default all six, comma separated), COVERAGE=1, SAMPLE, GLOBUS=1 (debug).
// Run it through `pnpm e2e:radius` (node needs a larger header limit for the Lidl pages). Local dev tool, not part of CI. It sends about 25 requests to the chains' hosts, Photon and Overpass, once (plus SAMPLE for COVERAGE).
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const repo = path.resolve(import.meta.dirname, "..", "..");
const runDir = path.join(import.meta.dirname, ".run");
fs.mkdirSync(runDir, { recursive: true });
const shim = path.join(runDir, "obsidianNodeShim.js");
fs.writeFileSync(
  shim,
  `const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) obsidian/1.8.10 Chrome/132.0.6834.210 Electron/34.3.0 Safari/537.36";
export async function requestUrl(o) {
  const res = await fetch(o.url, { method: o.method ?? "GET", headers: { "User-Agent": UA, ...(o.headers ?? {}) }, redirect: "follow" });
  const buf = await res.arrayBuffer();
  const headers = {};
  res.headers.forEach((v, k) => (headers[k] = v));
  return { status: res.status, headers, arrayBuffer: buf, get text() { return new TextDecoder().decode(buf); } };
}
export const Notice = class {};
`,
);
const bundle = path.join(runDir, "radiusReal.bundle.mjs");
await build({
  stdin: {
    contents: `
export * from "${repo}/src/radiusService";
export * from "${repo}/src/requestGate";
export * from "${repo}/src/stopsMerge";
export * from "${repo}/src/radiusSearch";
export * from "${repo}/src/chains/kauflandMarkets";
export * from "${repo}/src/chains/aldiNordStores";
export * from "${repo}/src/chains/penny";
export * from "${repo}/src/chains/fristoMarkets";
export * from "${repo}/src/chains/types";
export * from "${repo}/src/chains/globusMarkets";
export * from "${repo}/src/priceFetch";
export * from "${repo}/src/geocode";
`,
    resolveDir: repo,
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node22",
  alias: { obsidian: shim },
  outfile: bundle,
  logLevel: "error",
});
// The guarded fetch's clock uses `window.setTimeout`; node has none.
globalThis.window = globalThis;
const lib = await import(bundle);

const place = process.env.PLACE ?? "50667 Köln";
const radius = Number(process.env.RADIUS ?? 15);
const ms = (t) => `${((Date.now() - t) / 1000).toFixed(1)} s`;

const merges = [];
const host = {
  version: "dev",
  gate: new lib.RequestGate(),
  stores: {
    stops: async () => ({ stops: [], invalid: [] }),
    mergeSearch: async (input) => {
      merges.push(input);
      return { result: lib.mergeStops([], { ...input, written: [] }), reason: "written" };
    },
  },
};
const searcher = new lib.RadiusSearcher(host);

let t = Date.now();
const geo = await searcher.geocode(place);
console.log(
  `geocode "${place}": ${geo.status}${geo.reason ? ` (${geo.reason})` : ""} in ${ms(t)}${geo.offline ? " (offline fallback)" : ""}`,
);
for (const c of geo.candidates) console.log(`  ${c.kind}  ${c.label}  (${c.lat}, ${c.lng})`);
const home = geo.candidates[0];
if (!home) process.exit(1);

t = Date.now();
let stepAt = t;
let last = "";
const steps = [];
const result = await searcher.search(
  {
    home: { lat: home.lat, lng: home.lng },
    radius,
    chains: (process.env.CHAINS ?? "aldi-nord,aldi-sued,penny,kaufland,globus,fristo,lidl").split(","),
  },
  (id) => {
    if (last) steps.push(`${last} ${ms(stepAt)}`);
    last = id;
    stepAt = Date.now();
  },
);
steps.push(`${last} ${ms(stepAt)}`);
console.log(
  `search radius ${radius} km around (${home.lat}, ${home.lng}): ${result.status} in ${ms(t)}, ${result.requests} requests, ${(result.bytes / 1e6).toFixed(2)} MB`,
);
console.log(`timings per chain: ${steps.join(", ")}`);
for (const r of result.reports)
  console.log(
    `  ${r.name.padEnd(10)} ${r.status.padEnd(13)} inRadius=${r.inRadius} kept=${r.kept}` +
      `${r.reason ? ` reason=${r.reason}` : ""}${r.incomplete ? " incomplete" : ""}${r.why ? ` why=${r.why}` : ""}${r.hints.length ? ` hints=${r.hints.join("+")}` : ""}` +
      `${r.noCoordinates ? ` noCoords=${r.noCoordinates}` : ""}${r.pinsMissing ? ` pinsMissing=${r.pinsMissing}` : ""}${r.unplaced ? ` unplaced=${r.unplaced}` : ""}`,
  );
if (result.merge) console.log("merge counts:", JSON.stringify(result.merge.result.counts));
console.log("nearest per chain:");
const seen = new Set();
for (const f of merges[0]?.found ?? [])
  if (!seen.has(f.chain)) {
    seen.add(f.chain);
    console.log(`  ${f.chain}: ${f.name} (${f.address}) ${lib.distanceKm?.name ?? ""}`);
  }

if (process.env.COVERAGE === "1") {
  const sample = Number(process.env.SAMPLE ?? 60);
  const get = lib.createPriceGet({
    hosts: ["filiale.kaufland.de", "www.penny.de", "www.aldi-nord.de", "www.fristo.de"],
    maxBytes: 20_000_000,
    maxRequests: 400,
    gapMs: 1500,
  });
  const lists = {
    penny: await lib.loadMarketList(get.get),
    nord: await lib.listAldiNordStores(get.get),
    fristo: await lib.listFristoMarkets(get.get),
  };
  const stores = await lib.listKauflandStores(get.get);
  const towns = (...ls) => ls.flatMap((l) => l.map((m) => m.town).filter(Boolean));
  console.log(`Kaufland sitemap: ${stores.length} stores`);
  const report = (name, ls) => {
    const c = lib.kauflandCoverage(stores, towns(...ls));
    console.log(`  by name, ${name}: ${c.covered} of ${c.stores} (${((100 * c.covered) / c.stores).toFixed(1)} %)`);
  };
  report("Penny", [lists.penny]);
  report("Penny + Aldi Nord", [lists.penny, lists.nord]);
  report("Penny + Aldi Nord + Fristo", [lists.penny, lists.nord, lists.fristo]);
  // Ground truth: a random sample of store files. A real search starts 5-15 km from a store, at a place rounded to 2 decimals, and reads the
  // files of the towns of the index (radius 15 + 5 km reach, nearest town first, at most 40 files). The store counts as found when its file is
  // among them. Three random places per store (bearing and distance 5-15 km); the old measure (the search starts at the store itself, whose own
  // town is then first) is printed beside it: it is an upper bound.
  const pick = [...stores].sort(() => Math.random() - 0.5).slice(0, sample);
  const all = [...lists.penny, ...lists.nord, ...lists.fristo];
  const away = (from) => {
    const km = 5 + Math.random() * 10;
    const a = Math.random() * 2 * Math.PI;
    const lat = from.lat + (km * Math.cos(a)) / 111.19;
    const lng = from.lng + (km * Math.sin(a)) / (111.19 * Math.cos((from.lat * Math.PI) / 180));
    return { lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100 };
  };
  const tally = () => ({ n: 0, hit: 0, pennyOnly: 0 });
  const offset = tally();
  const atStore = tally();
  const missed = [];
  const reaches = (ls, home, id) =>
    lib.kauflandCandidates(stores, lib.townIndex([ls], home, 20), 40).some((c) => c.id === id);
  let tried = 0;
  for (const s of pick) {
    const r = await lib.readKauflandStores([s.id], get.get);
    const m = r.markets[0];
    if (!m || m.lat === undefined) continue;
    tried++;
    const store = { lat: m.lat, lng: m.lon };
    const homes = [store, away(store), away(store), away(store)];
    homes.forEach((home, i) => {
      const t = i === 0 ? atStore : offset;
      t.n++;
      if (reaches(all, home, s.id)) t.hit++;
      else if (i > 0) missed.push(`${s.slug} (${m.town})`);
      if (reaches(lists.penny, home, s.id)) t.pennyOnly++;
    });
  }
  const pct = (t) =>
    `${t.hit} of ${t.n} (${((100 * t.hit) / t.n).toFixed(1)} %) with the combined index, ${t.pennyOnly} (${((100 * t.pennyOnly) / t.n).toFixed(1)} %) with Penny alone`;
  console.log(`  ground truth over ${tried} sampled stores, radius 15 + 5 km reach, 40 files:`);
  console.log(`    places 5-15 km away, rounded to 2 decimals: ${pct(offset)}`);
  console.log(`    search starting at the store itself (upper bound): ${pct(atStore)}`);
  if (missed.length) console.log(`    missed (away): ${[...new Set(missed)].join(", ")}`);
  const dist = all.map((m) => m.town).filter((t) => t && /[-/(]/.test(t));
  console.log(
    `  towns of the index lists written with a district or bracket: ${dist.length} of ${all.length}, e.g. ${dist.slice(0, 5).join(" | ")}`,
  );
}

if (process.env.GLOBUS === "1") {
  // Debug aid: the Globus stores the pre-filter takes around the place and what Photon says for each address.
  const get = lib.createPriceGet({
    hosts: ["www.globus.de", "produkte.globus.de", "photon.komoot.io", "www.penny.de", "www.aldi-nord.de"],
    maxBytes: 30_000_000,
  });
  const stores = await lib.listGlobusMarkets(get.get);
  const lists = [await lib.loadMarketList(get.get), await lib.listAldiNordStores(get.get)];
  const cents = lib.centroids(lists);
  const { near, unplaced } = lib.globusPrefilter(stores, { lat: home.lat, lng: home.lng }, radius, cents);
  console.log(`Globus: ${stores.length} stores, ${near.length} near, ${unplaced} unplaced`);
  for (const m of near.slice(0, 5)) {
    const zip = m.zip ?? "";
    const check = { zip, centroid: cents.zip.get(zip), marginKm: lib.GLOBUS_MARGIN_KM };
    const pin = await lib.pinOf(lib.addressOf(m), get.get, check);
    console.log(`  ${m.id} "${lib.addressOf(m)}" -> ${pin ? `${pin.lat}, ${pin.lng}` : "no hit"}`);
  }
}
