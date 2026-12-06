// "Where do you shop?" in the preview (?laeden=1, ?nahe=...): a pretend place lookup and radius search without network, over the same note
// functions the plugin uses (src/storesPlace.ts for the place, src/stopsWrite.ts for the merge of a search). Made-up places and stores around a
// postcode in Köln, no real addresses. "50667 Köln" and "Köln" find candidates, "Neustadt" finds several, "Nirgendwo" finds none, "Offline" gives the
// postcode fallback, "Fehler" a failure of the service. The search gives every kind of result per chain (found, cut, none, Aldi Nord with the Süd
// reason, failed, best effort). ?nahe=leer: empty note, ?nahe=ort: place set, ?nahe=liste: place and stops, ?nahe=bestaetigt: the notice of the
// first search is confirmed already.
import { buildOutcome, type ChainRead } from "../src/radiusSearch";
import { edeka } from "../src/chains/edeka";
import { rewe } from "../src/chains/rewe";
import type { Market } from "../src/chains/types";
import { frontMatterOf, applyPlace, type PlaceChange } from "../src/storesPlace";
import { mergeStopsText } from "../src/stopsWrite";
import { noteLangOf } from "./previewNearNote";
import type { NoteLang } from "../src/noteFormat";
import type { NearApi } from "../src/nearApi";
import type { GeocodeResult } from "../src/radiusService";
import { placeholderFetch } from "./previewMapTiles";

const HOME = { lat: 50.94, lng: 6.96 };

const city = (label: string, lat: number, lng: number, postcode?: string) => ({
  label,
  lat,
  lng,
  kind: postcode ? ("postcode" as const) : ("place" as const),
  ...(postcode ? { postcode } : {}),
});

function geocode(typed: string): GeocodeResult {
  const t = typed.trim().toLowerCase();
  if (t === "nirgendwo") return { status: "none", candidates: [] };
  if (t === "fehler") return { status: "failed", candidates: [], reason: "offline" };
  if (t === "offline")
    return {
      status: "found",
      candidates: [city("50667", HOME.lat, HOME.lng, "50667")],
      offline: true,
      reason: "offline",
    };
  if (t === "neustadt")
    return {
      status: "found",
      candidates: [
        city("Neustadt, Beispielland", 50.1, 8.2),
        city("Neustadt an der Probe, Musterland", 49.5, 11.1),
        city("Neustadt-Mitte, Testland", 52.2, 9.4),
      ],
    };
  return { status: "found", candidates: [city("50667 Köln, Nordrhein-Westfalen", HOME.lat, HOME.lng, "50667")] };
}

/** Made-up stores around the place; `n` stores of the chain at about the given distances (km) in different directions. */
function markets(chain: Market["chain"], name: string, kms: number[], idOf: (n: number) => string): Market[] {
  return kms.map((km, n) => {
    const angle = (n * 2.3 + chain.length) % (2 * Math.PI);
    const lat = HOME.lat + (km / 111) * Math.cos(angle);
    const lon = HOME.lng + (km / 70) * Math.sin(angle);
    return {
      chain,
      id: idOf(n),
      label: `${name}, Beispielweg ${n + 1}`,
      name: `${name} Beispielweg ${n + 1}`,
      street: `Beispielweg ${n + 1}`,
      zip: `5066${n + 1}`,
      town: "Köln",
      lat: Math.round(lat * 1e5) / 1e5,
      lon: Math.round(lon * 1e5) / 1e5,
    };
  });
}

function reads(): Map<string, ChainRead> {
  const out = new Map<string, ChainRead>();
  out.set("aldi-nord", { markets: [] });
  out.set("aldi-sued", {
    markets: markets("aldi-sued", "Aldi Süd", [2.1, 4.8, 7.3, 9.9, 13.2], (n) => `osm:node/${900100 + n}`),
    hints: ["bestEffort"],
  });
  out.set("penny", { markets: markets("penny", "Penny", [1.4, 3.9, 6.2, 11.8], (n) => String(555100 + n)) });
  out.set("kaufland", {
    markets: markets("kaufland", "Kaufland", [5.5, 12.4], (n) => `DE${5100 + n}`),
    hints: ["townsOnly"],
  });
  out.set("globus", { markets: [], error: "blocked" });
  out.set("fristo", { markets: [] });
  out.set("lidl", { markets: markets("lidl", "Lidl", [2.8, 6.6, 8.1], (n) => `DE${90100 + n}`) });
  return out;
}

/** Made-up EDEKA markets of the market search (invented names and addresses). */
function edekaMarkets(): Market[] {
  return [
    { name: "EDEKA Beispiel", street: "Musterweg 1", id: "300101" },
    { name: "EDEKA Probe", street: "Testallee 22", id: "300102" },
    { name: "Marktkauf Muster", street: "Erfundener Platz 3", id: "300103" },
  ].map((m, n) => ({
    chain: "edeka" as const,
    id: m.id,
    label: `${m.name}, ${m.street}, 50667 Köln`,
    name: m.name,
    street: m.street,
    zip: "50667",
    town: "Köln",
    lat: 50.94 + n * 0.01,
    lon: 6.96 + n * 0.01,
  }));
}

/** Made-up REWE pickup markets of the market selection (invented names and addresses). */
function reweMarkets(): Market[] {
  return [
    { street: "Musterweg 2", id: "4300101", town: "Köln / Mitte" },
    { street: "Testallee 33", id: "4300102", town: "Köln / Nord" },
    { street: "Erfundener Platz 4", id: "4300103", town: "Köln / Süd" },
  ].map((m, n) => ({
    chain: "rewe" as const,
    id: m.id,
    label: `REWE Markt, ${m.street}, 50667 ${m.town}`,
    name: "REWE Markt",
    street: m.street,
    zip: "50667",
    town: m.town,
    lat: 50.94 + n * 0.01,
    lon: 6.96 + n * 0.01,
  }));
}

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/** The pretend near API over the note text of the preview. */
export function previewNear(o: {
  lang: NoteLang;
  text: () => string;
  set: (text: string) => void;
  render: () => void;
  confirmed: boolean;
}): NearApi {
  let cancelled = false;
  let confirmed = o.confirmed;
  return {
    geocode: async (typed) => {
      await wait(350);
      return geocode(typed);
    },
    search: async (req, onStep) => {
      cancelled = false;
      const all = reads();
      for (const id of req.chains) {
        onStep(id);
        await wait(350);
        if (cancelled) return { status: "cancelled", reports: [], requests: 0, bytes: 0 };
      }
      const picked = new Map([...all].filter(([id]) => req.chains.includes(id as never)));
      const outcome = buildOutcome(req.home, req.radius, req.chains, picked);
      const r = mergeStopsText(
        o.text(),
        {
          found: outcome.found,
          home: req.home,
          radius: req.radius,
          failed: outcome.failed,
          searched: outcome.searched,
        },
        noteLangOf(o.text(), o.lang),
      );
      o.set(r.text);
      o.render();
      return {
        status: "done",
        reports: outcome.reports,
        merge: { result: r.result, reason: r.reason },
        requests: 20,
        bytes: 9e6,
      };
    },
    cancel: () => void (cancelled = true),
    findEdeka: async (typed) => {
      await wait(350);
      const t = typed.trim().toLowerCase();
      const status = t === "nirgendwo" ? "none" : t === "fehler" ? "offline" : "found";
      return { chain: edeka, status, markets: status === "found" ? edekaMarkets() : [] };
    },
    // Like the service: not on a phone (`?mobil=1` is the phone of the preview), ADR 0018 choice 7.
    reweOffered: () => !new URLSearchParams(location.search).has("mobil"),
    findRewe: async (typed) => {
      await wait(350);
      const t = typed.trim().toLowerCase();
      const status = !/\d{5}/.test(t) ? "ambiguous" : t === "00000" ? "none" : t === "99999" ? "offline" : "found";
      return { chain: rewe, status, markets: status === "found" ? reweMarkets() : [] };
    },
    setPlace: (change: PlaceChange) => {
      o.set(withPlace(o.text(), o.lang, change));
      o.render();
      return Promise.resolve({ written: true });
    },
    confirmed: () => confirmed,
    confirm: () => void (confirmed = true),
    tiles: { version: "1.2.0-beta.5", fetch: placeholderFetch },
  };
}

/** The note text with the place fields changed in its front matter (flat keys, one line each). */
export function withPlace(text: string, lang: NoteLang, change: PlaceChange): string {
  const lines = text.split("\n");
  const end = lines[0] === "---" ? lines.indexOf("---", 1) : -1;
  const fm = frontMatterOf(lines) ?? {};
  const own = noteLangOf(text, lang);
  applyPlace(fm, own, change);
  const yaml = Object.entries(fm).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
  const body = end > 0 ? lines.slice(end + 1) : lines;
  return ["---", ...yaml, "---", ...body].join("\n");
}
