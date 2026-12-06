// @vitest-environment jsdom
// The shared setup of the tests of "Where do you shop?" on the page "Stores & prices" (#330): a fake plugin that uses the same note functions as the
// plugin, the page around it and the small helpers (mount, click, type a place). The tests are in tests/near*.test.tsx.
import { afterEach } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { StoresPage } from "../src/ui/storesPage";
import { useStoresUi, type StoresResult } from "../src/ui/storesUi";
import { editStoresNote, type StoresEdit } from "../src/storesEdit";
import { IDLE, type PricesApi } from "../src/fetchProgress";
import { edeka } from "../src/chains/edeka";
import { rewe } from "../src/chains/rewe";
import type { Market } from "../src/chains/types";
import type { ChainSearch } from "../src/findStores";
import type { NearApi } from "../src/nearApi";
import type { GeocodeResult, RadiusResult } from "../src/radiusService";
import type { ChainReport } from "../src/radiusSearch";
import { applyPlace, frontMatterOf, type PlaceChange } from "../src/storesPlace";
import { mergeStopsText } from "../src/stopsWrite";
import { setLanguage } from "../src/i18n";
import { useGuide } from "./setupHarness";

export const g = useGuide();
/** An invented EDEKA market, as the market search gives it. */
export const EDEKA_MARKET: Market = {
  chain: "edeka",
  id: "123456",
  label: "EDEKA Beispiel, Musterweg 1, 50667 Köln",
  name: "EDEKA Beispiel",
  street: "Musterweg 1",
  zip: "50667",
  town: "Köln",
  lat: 50.94,
  lon: 6.96,
};
/** An invented REWE market, as the market selection gives it. */
export const REWE_MARKET: Market = {
  chain: "rewe",
  id: "1234567",
  label: "REWE Markt, Musterweg 2, 50667 Köln / Mitte",
  name: "REWE Markt",
  street: "Musterweg 2",
  zip: "50667",
  town: "Köln / Mitte",
  lat: 50.94,
  lon: 6.96,
};
export const FOUND: GeocodeResult = {
  status: "found",
  candidates: [
    { label: "50667 Köln, Nordrhein-Westfalen", lat: 50.94, lng: 6.96, kind: "postcode", postcode: "50667" },
  ],
};
export const report = (r: Partial<ChainReport>): ChainReport => ({
  id: "penny",
  name: "Penny",
  status: "found",
  inRadius: 1,
  kept: 1,
  hints: [],
  noCoordinates: 0,
  incomplete: false,
  ...r,
});

/** The state the tests set and the fake plugin reads. */
export const st: {
  text: string;
  confirmed: boolean;
  fetching: boolean;
  /** The page gets the price fetcher (an idle one unless `fetching`), so the bar with its hints is on it. */
  withPrices: boolean;
  geocodeAnswer: GeocodeResult;
  /** When set, the next edits answer this and write nothing (the note changed under the tap). */
  editAnswer: StoresResult | undefined;
  /** When set, the search answers this and writes nothing. */
  searchAnswer: RadiusResult | undefined;
  /** The plan page's hint asked to start at the place field. */
  startAtField: boolean;
  /** When set, a search waits for it (the search is "on" meanwhile). */
  searchGate: Promise<void> | undefined;
  /** What the search of EDEKA's markets answers. */
  edekaAnswer: ChainSearch;
  /** What the search of REWE's markets answers. */
  reweAnswer: ChainSearch;
  /** REWE is offered on this device (false: a phone). */
  reweOffered: boolean;
  /** The text of the prices notes per chain id that the page gets (what the plugin reads from the vault). */
  catalogs: Record<string, string> | undefined;
} = {
  text: "",
  confirmed: false,
  fetching: false,
  withPrices: false,
  geocodeAnswer: FOUND,
  editAnswer: undefined,
  searchAnswer: undefined,
  startAtField: false,
  searchGate: undefined,
  edekaAnswer: { chain: edeka, status: "found", markets: [EDEKA_MARKET] },
  reweAnswer: { chain: rewe, status: "found", markets: [REWE_MARKET] },
  reweOffered: true,
  catalogs: undefined,
};
/** The gate as the price fetcher holds it while `fetching` is set (the pages follow the gate, #300). */
const gate = { held: () => (st.fetching ? ("fetch" as const) : null), subscribe: () => () => undefined };
export const calls = {
  geocode: [] as string[],
  search: [] as unknown[],
  setPlace: [] as PlaceChange[],
  tiles: 0,
  edeka: [] as string[],
  rewe: [] as string[],
};

/** The fake plugin: the same note functions as the plugin, so what the page shows is what the note holds. */
const api: NearApi = {
  geocode: (typed) => {
    calls.geocode.push(typed);
    return Promise.resolve(st.geocodeAnswer);
  },
  search: (req) => {
    calls.search.push(req);
    if (st.searchAnswer) return Promise.resolve(st.searchAnswer);
    const merged = mergeStopsText(
      st.text,
      {
        found: [
          { chain: "Penny", name: "Penny Köln", address: "Weg 1, 50667 Köln", lat: 50.95, lng: 6.97, id: "555100" },
        ],
        home: req.home,
        radius: req.radius,
        searched: ["penny"],
      },
      "en",
    );
    st.text = merged.text;
    const result: RadiusResult = {
      status: "done",
      reports: [
        report({}),
        report({ id: "aldi-nord", name: "Aldi Nord", status: "none", inRadius: 0, kept: 0, hints: ["suedHere"] }),
        report({ id: "globus", name: "Globus", status: "failed", reason: "blocked", inRadius: 0, kept: 0 }),
        report({ id: "netto", name: "Netto", status: "notSearchable", why: "bot", inRadius: 0, kept: 0 }),
      ],
      merge: { result: merged.result, reason: merged.reason },
      requests: 3,
      bytes: 100,
    };
    return Promise.resolve(result);
  },
  cancel: () => undefined,
  findEdeka: (typed) => {
    calls.edeka.push(typed);
    return Promise.resolve(st.edekaAnswer);
  },
  reweOffered: () => st.reweOffered,
  findRewe: (typed) => {
    calls.rewe.push(typed);
    return Promise.resolve(st.reweAnswer);
  },
  setPlace: (change) => {
    calls.setPlace.push(change);
    const lines = st.text.split("\n");
    const fm = frontMatterOf(lines) ?? {};
    applyPlace(fm, "en", change);
    const end = lines[0] === "---" ? lines.indexOf("---", 1) : -1;
    const yaml = Object.entries(fm).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
    st.text = ["---", ...yaml, "---", ...(end > 0 ? lines.slice(end + 1) : lines)].join("\n");
    return Promise.resolve({ written: true });
  },
  requests: gate,
  confirmed: () => st.confirmed,
  confirm: () => void (st.confirmed = true),
  tiles: {
    version: "1.2.0",
    fetch: () => {
      calls.tiles++;
      return Promise.resolve({ status: 404, headers: {}, body: new ArrayBuffer(0) });
    },
  },
};
const prices: PricesApi = {
  requests: gate,
  state: () => ({ ...IDLE, running: st.fetching }),
  subscribe: () => () => undefined,
  run: () => Promise.resolve(),
  cancel: () => undefined,
  confirmed: () => true,
  confirm: () => undefined,
  chainsInUse: () => [],
  autoOn: () => false,
  autoStored: () => undefined,
  setAuto: () => undefined,
  auto: () => Promise.resolve(),
};
export const edits: StoresEdit[] = [];

function Page() {
  const [t, setT] = useState(st.text);
  const ui = useStoresUi();
  useEffect(() => {
    if (st.startAtField) ui.setNearFocus(true);
  }, []);
  // The fake plugin changes `text` outside of Preact: the page reads it again after every call, as the view does after a vault change.
  const again = () => setT(st.text);
  const wrapped: NearApi = {
    ...api,
    geocode: async (x) => api.geocode(x),
    search: async (req, step) => {
      await st.searchGate;
      const r = await api.search(req, step);
      again();
      return r;
    },
    setPlace: async (c) => {
      const r = await api.setPlace(c);
      again();
      return r;
    },
  };
  return h(StoresPage, {
    text: t,
    ui,
    near: wrapped,
    ...(st.catalogs ? { catalogs: st.catalogs } : {}),
    ...(st.fetching || st.withPrices ? { prices } : {}),
    onEdit: (e: StoresEdit) => {
      edits.push(e);
      if (st.editAnswer) return Promise.resolve(st.editAnswer);
      const r = editStoresNote(st.text, e, "en");
      if (r.reason === "written") {
        st.text = r.text;
        setT(r.text);
      }
      return Promise.resolve(r.reason);
    },
    onOpenNote: () => undefined,
    onBack: () => undefined,
  });
}
export const mount = (t: string) => {
  st.text = t;
  return act(() => render(h(Page, {}), g.root));
};
export const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
export const click = (selector: string) =>
  act(async () => {
    g.root.querySelector<HTMLElement>(selector)!.click();
    await new Promise((r) => setTimeout(r, 0));
  });
export const input = (v: string) =>
  act(() => {
    const el = g.root.querySelector<HTMLInputElement>("#rz-near-ort")!;
    el.value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
export const lookup = async (v: string) => {
  await input(v);
  await act(async () => {
    g.root.querySelector("form.rz-near-ort")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
  });
};
export const PLACE = '---\nplace: "50667 Köln"\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n# Stores\n';

afterEach(() => {
  st.confirmed = false;
  st.fetching = false;
  st.withPrices = false;
  st.geocodeAnswer = FOUND;
  st.editAnswer = undefined;
  st.searchAnswer = undefined;
  st.startAtField = false;
  st.searchGate = undefined;
  st.edekaAnswer = { chain: edeka, status: "found", markets: [EDEKA_MARKET] };
  st.reweAnswer = { chain: rewe, status: "found", markets: [REWE_MARKET] };
  st.reweOffered = true;
  st.catalogs = undefined;
  calls.geocode.length = calls.search.length = calls.setPlace.length = calls.edeka.length = calls.rewe.length = 0;
  calls.tiles = 0;
  edits.length = 0;
  setLanguage("en");
});
