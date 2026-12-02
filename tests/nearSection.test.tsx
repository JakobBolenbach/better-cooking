// @vitest-environment jsdom
// "Where do you shop?" on the page "Stores & prices" (#330): what is asked and when, the notice of the first search, the result, the stops list and the map.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { StoresPage } from "../src/ui/storesPage";
import { useStoresUi, type StoresResult } from "../src/ui/storesUi";
import { editStoresNote, type StoresEdit } from "../src/storesEdit";
import { IDLE, type PricesApi } from "../src/fetchProgress";
import type { NearApi } from "../src/nearApi";
import type { GeocodeResult, RadiusResult } from "../src/radiusService";
import type { ChainReport } from "../src/radiusSearch";
import { applyPlace, frontMatterOf, type PlaceChange } from "../src/storesPlace";
import { mergeStopsText } from "../src/stopsWrite";
import { setLanguage } from "../src/i18n";
import { useGuide } from "./setupHarness";

const g = useGuide();
const FOUND: GeocodeResult = {
  status: "found",
  candidates: [
    { label: "50667 Köln, Nordrhein-Westfalen", lat: 50.94, lng: 6.96, kind: "postcode", postcode: "50667" },
  ],
};
const report = (r: Partial<ChainReport>): ChainReport => ({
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

let text = "";
let confirmed = false;
let fetching = false;
let geocodeAnswer: GeocodeResult = FOUND;
/** When set, the next edits answer this and write nothing (the note changed under the tap). */
let editAnswer: StoresResult | undefined;
/** When set, the search answers this and writes nothing. */
let searchAnswer: RadiusResult | undefined;
/** The plan page's hint asked to start at the place field. */
let startAtField = false;
const calls = { geocode: [] as string[], search: [] as unknown[], setPlace: [] as PlaceChange[], tiles: 0 };

/** The fake plugin: the same note functions as the plugin, so what the page shows is what the note holds. */
const api: NearApi = {
  geocode: (typed) => {
    calls.geocode.push(typed);
    return Promise.resolve(geocodeAnswer);
  },
  search: (req) => {
    calls.search.push(req);
    if (searchAnswer) return Promise.resolve(searchAnswer);
    const merged = mergeStopsText(
      text,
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
    text = merged.text;
    const result: RadiusResult = {
      status: "done",
      reports: [
        report({}),
        report({ id: "aldi-nord", name: "Aldi Nord", status: "none", inRadius: 0, kept: 0, hints: ["suedHere"] }),
        report({ id: "globus", name: "Globus", status: "failed", reason: "blocked", inRadius: 0, kept: 0 }),
        report({ id: "edeka", name: "EDEKA", status: "notSearchable", why: "terms", inRadius: 0, kept: 0 }),
      ],
      merge: { result: merged.result, reason: merged.reason },
      requests: 3,
      bytes: 100,
    };
    return Promise.resolve(result);
  },
  cancel: () => undefined,
  setPlace: (change) => {
    calls.setPlace.push(change);
    const lines = text.split("\n");
    const fm = frontMatterOf(lines) ?? {};
    applyPlace(fm, "en", change);
    const end = lines[0] === "---" ? lines.indexOf("---", 1) : -1;
    const yaml = Object.entries(fm).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
    text = ["---", ...yaml, "---", ...(end > 0 ? lines.slice(end + 1) : lines)].join("\n");
    return Promise.resolve({ written: true });
  },
  confirmed: () => confirmed,
  confirm: () => void (confirmed = true),
  tiles: {
    version: "1.2.0",
    fetch: () => {
      calls.tiles++;
      return Promise.resolve({ status: 404, headers: {}, body: new ArrayBuffer(0) });
    },
  },
};
const prices: PricesApi = {
  state: () => ({ ...IDLE, running: fetching }),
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
const edits: StoresEdit[] = [];

function Page() {
  const [t, setT] = useState(text);
  const ui = useStoresUi();
  useEffect(() => {
    if (startAtField) ui.setNearFocus(true);
  }, []);
  // The fake plugin changes `text` outside of Preact: the page reads it again after every call, as the view does after a vault change.
  const again = () => setT(text);
  const wrapped: NearApi = {
    ...api,
    geocode: async (x) => api.geocode(x),
    search: async (req, step) => {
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
    ...(fetching ? { prices } : {}),
    onEdit: (e: StoresEdit) => {
      edits.push(e);
      if (editAnswer) return Promise.resolve(editAnswer);
      const r = editStoresNote(text, e, "en");
      if (r.reason === "written") {
        text = r.text;
        setT(r.text);
      }
      return Promise.resolve(r.reason);
    },
    onOpenNote: () => undefined,
    onBack: () => undefined,
  });
}
const mount = (t: string) => {
  text = t;
  return act(() => render(h(Page, {}), g.root));
};
const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const click = (selector: string) =>
  act(async () => {
    g.root.querySelector<HTMLElement>(selector)!.click();
    await new Promise((r) => setTimeout(r, 0));
  });
const input = (v: string) =>
  act(() => {
    const el = g.root.querySelector<HTMLInputElement>("#rz-near-ort")!;
    el.value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const lookup = async (v: string) => {
  await input(v);
  await act(async () => {
    g.root.querySelector("form.rz-near-ort")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
  });
};
const PLACE = '---\nplace: "50667 Köln"\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n# Stores\n';

afterEach(() => {
  confirmed = false;
  fetching = false;
  geocodeAnswer = FOUND;
  editAnswer = undefined;
  searchAnswer = undefined;
  startAtField = false;
  calls.geocode.length = calls.search.length = calls.setPlace.length = 0;
  calls.tiles = 0;
  edits.length = 0;
  setLanguage("en");
});

describe("minimum-input hint", () => {
  it("is shown for an empty note, with a button to the place field", async () => {
    await mount("# Stores\n");
    const hint = g.root.querySelector("[data-needs-input]")!;
    expect(hint.textContent).toContain("The shopping plan still needs your place or a store.");
    const focus = vi.spyOn(g.root.querySelector<HTMLInputElement>("#rz-near-ort")!, "focus");
    await act(() => hint.querySelector("button")!.click());
    expect(focus).toHaveBeenCalled();
  });
  it("is gone once the note has a place", async () => {
    await mount(PLACE);
    expect(g.root.querySelector("[data-needs-input]")).toBeNull();
  });
});

describe("coming from the plan page", () => {
  it("focuses the place field once when the hint on the plan page asked for it", async () => {
    startAtField = true;
    await mount("# Stores\n");
    await flush();
    expect(document.activeElement?.id).toBe("rz-near-ort");
  });
});

describe("place", () => {
  it("asks nothing until Look up place; then a candidate is picked and written", async () => {
    await mount("# Stores\n");
    expect(calls.geocode).toEqual([]);
    await lookup("50667 Köln");
    expect(calls.geocode).toEqual(["50667 Köln"]);
    expect(calls.setPlace).toEqual([]);
    await click("[data-candidate]");
    expect(calls.setPlace).toEqual([{ text: "50667 Köln, Nordrhein-Westfalen", coords: { lat: 50.94, lng: 6.96 } }]);
    expect(g.root.textContent).toContain("Your place: 50667 Köln, Nordrhein-Westfalen");
    expect(g.root.querySelector("[data-needs-input]")).toBeNull();
  });
  it("asks for a postcode or town instead of looking up an empty field", async () => {
    await mount("# Stores\n");
    await lookup("  ");
    expect(calls.geocode).toEqual([]);
    expect(g.root.textContent).toContain("Enter a postcode or a town.");
  });
  it("says so when the place is unknown, when the service failed and when the answer is the offline fallback", async () => {
    await mount("# Stores\n");
    geocodeAnswer = { status: "none", candidates: [] };
    await lookup("Nowhere");
    expect(g.root.textContent).toContain("I do not know that place.");
    geocodeAnswer = { status: "failed", candidates: [], reason: "offline" };
    await lookup("Nowhere");
    expect(g.root.textContent).toContain("The place lookup (Photon) cannot be reached right now: No connection.");
    geocodeAnswer = { ...FOUND, offline: true, reason: "offline" };
    await lookup("50667");
    expect(g.root.textContent).toContain("Offline: an approximation");
    expect(g.root.querySelector("[data-candidate]")).not.toBeNull();
  });
  it("writes the radius of a chip into the note and shows the drive time", async () => {
    await mount(PLACE);
    expect(g.root.textContent).toContain("15 km: about 20–29 min by car");
    await click('[data-radius="20"]');
    expect(calls.setPlace).toEqual([{ radius: 20 }]);
    expect(g.root.querySelector('[data-radius="20"]')?.getAttribute("aria-checked")).toBe("true");
    expect(g.root.textContent).toContain("20 km: about 26–39 min by car");
  });
  it("lists the chains that cannot be searched, each with its reason", async () => {
    await mount(PLACE);
    const t = g.root.querySelector(".rz-near-nicht")!.textContent;
    for (const n of ["EDEKA", "REWE", "Netto", "dm", "Rossmann"]) expect(t).toContain(n);
    expect(t).toContain("The terms of use forbid automatic reading.");
  });
});

describe("search", () => {
  it("needs a place first and sends nothing", async () => {
    await mount("# Stores\n");
    await click("[data-near-search]");
    expect(calls.search).toEqual([]);
    expect(g.root.textContent).toContain("Pick your place first.");
  });
  it("shows the notice once per device before the first search, then searches", async () => {
    await mount(PLACE);
    await click("[data-near-search]");
    expect(calls.search).toEqual([]);
    const notice = g.root.querySelector("[data-near-notice]")!;
    expect(notice.textContent).toContain("photon.komoot.io");
    expect(notice.textContent).toContain("overpass-api.de");
    expect(notice.textContent).toContain("www.penny.de");
    await click("[data-near-yes]");
    expect(confirmed).toBe(true);
    expect(calls.search).toEqual([
      {
        home: { lat: 50.94, lng: 6.96 },
        radius: 15,
        chains: ["aldi-nord", "aldi-sued", "penny", "kaufland", "globus", "fristo", "lidl"],
      },
    ]);
    expect(g.root.querySelector("[data-near-notice]")).toBeNull();
  });
  it("names the servers the search asks, not those of the price fetch", async () => {
    await mount(PLACE);
    for (const n of ["Aldi Nord", "Aldi Süd", "Globus", "Fristo", "Lidl", "Penny"])
      await act(() =>
        [...g.root.querySelectorAll<HTMLInputElement>('.rz-near input[type="checkbox"]')]
          .find((i) => i.parentElement?.textContent?.trim() === n)!
          .click(),
      );
    await click("[data-near-search]");
    const hosts = g.root.querySelector("[data-near-notice]")!.textContent;
    for (const h of ["filiale.kaufland.de", "www.penny.de", "www.aldi-nord.de", "www.fristo.de"])
      expect(hosts).toContain(h);
    for (const h of ["photon.komoot.io", "overpass-api.de", "leaflets.schwarz", "aldi-sued.de"])
      expect(hosts).not.toContain(h);
  });
  it("does not show the notice again once it was confirmed", async () => {
    confirmed = true;
    await mount(PLACE);
    await click("[data-near-search]");
    expect(calls.search).toHaveLength(1);
    expect(g.root.querySelector("[data-near-notice]")).toBeNull();
  });
  it("searches only the ticked chains", async () => {
    confirmed = true;
    await mount(PLACE);
    for (const n of ["Aldi Nord", "Aldi Süd", "Kaufland", "Globus", "Fristo", "Lidl"])
      await act(() =>
        [...g.root.querySelectorAll<HTMLInputElement>('.rz-near input[type="checkbox"]')]
          .find((i) => i.parentElement?.textContent?.trim() === n)!
          .click(),
      );
    await click("[data-near-search]");
    expect(calls.search).toEqual([{ home: { lat: 50.94, lng: 6.96 }, radius: 15, chains: ["penny"] }]);
  });
  it("is off while prices are being fetched", async () => {
    fetching = true;
    await mount(PLACE);
    expect(g.root.querySelector<HTMLButtonElement>("[data-near-search]")!.disabled).toBe(true);
    expect(g.root.textContent).toContain("Prices are being fetched.");
  });
  it("shows the result per chain and the counts of the merge", async () => {
    confirmed = true;
    await mount(PLACE);
    await click("[data-near-search]");
    const r = g.root.querySelector("[data-near-result]")!;
    expect(r.querySelector('[data-chain="penny"]')?.textContent).toContain("1 found");
    expect(r.querySelector('[data-chain="aldi-nord"]')?.textContent).toContain("Aldi Nord");
    expect(r.textContent).toContain("Not searched.");
    expect(r.textContent).toContain("The site refuses the request.");
    expect(r.querySelector('[data-chain="edeka"]')).toBeNull();
    expect(r.querySelector("[data-near-merge]")?.textContent).toContain("New: 1, removed: 0, kept: 0.");
  });
  it("adds a chain anyway as a stop without position and then says so", async () => {
    confirmed = true;
    await mount(PLACE);
    await click("[data-near-search]");
    await click('[data-add-anyway="globus"]');
    expect(edits).toEqual([{ kind: "addChainStop", chain: "globus" }]);
    expect(text).toContain("| Globus | Globus |");
    expect(g.root.querySelector('[data-chain="globus"]')?.textContent).toContain("added, not on the route");
  });
});

describe("OpenStreetMap credit", () => {
  const OSM_ROWS = (chain: string) =>
    `${PLACE}\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| ${chain} | ${chain} Near | Weg 1 | 50.95000, 6.97000 | ${chain === "Globus" ? "ktr/koeln-test" : "77"} | auto |\n`;
  it("stands under the hits of the place lookup", async () => {
    await mount("# Stores\n");
    await lookup("50667");
    expect(g.root.querySelector(".rz-near-treffer")!.textContent).toContain("© OpenStreetMap contributors");
  });
  it("stands under the stops that come from OpenStreetMap data (Aldi Süd, Globus pins), not under others", async () => {
    await mount(OSM_ROWS("Aldi Süd"));
    expect(g.root.querySelector("[data-near-stops]")!.textContent).toContain("© OpenStreetMap contributors");
    await act(() => render(null, g.root));
    await mount(OSM_ROWS("Globus"));
    expect(g.root.querySelector("[data-near-stops]")!.textContent).toContain("© OpenStreetMap contributors");
    await act(() => render(null, g.root));
    await mount(OSM_ROWS("Penny"));
    expect(g.root.querySelector("[data-near-stops]")!.textContent).not.toContain("© OpenStreetMap contributors");
  });
});

describe("edits that do not write", () => {
  const AUTO_ROW = `${PLACE}\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny Near | Weg 1 | 50.95000, 6.97000 | 1111 | auto |\n| Aldi Süd | Aldi Süd | | | | auto |\n`;
  const FAILED_SUED = {
    status: "done",
    reports: [report({ id: "aldi-sued", name: "Aldi Süd", status: "failed", reason: "error", inRadius: 0, kept: 0 })],
    requests: 1,
    bytes: 1,
  } as RadiusResult;
  it("sets a chain row that is there but not yes to yes, instead of a dead button", async () => {
    confirmed = true;
    await mount(AUTO_ROW);
    searchAnswer = FAILED_SUED;
    await click("[data-near-search]");
    await click('[data-add-anyway="aldi-sued"]');
    expect(edits).toEqual([expect.objectContaining({ kind: "stopUse", use: "yes" })]);
    expect(text).toContain("| Aldi Süd | Aldi Süd | | | | yes |");
    expect(g.root.querySelector('[data-chain="aldi-sued"]')?.textContent).toContain("added, not on the route");
  });
  it("says so when the note changed between reading and the tap, and writes nothing", async () => {
    await mount(AUTO_ROW);
    editAnswer = "notFound";
    await act(async () => {
      g.root.querySelector<HTMLElement>('[data-use="no"]')!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(g.root.querySelector("[data-near-edit-said]")!.textContent).toContain("The note changed in the meantime");
    editAnswer = "written";
    await act(async () => {
      g.root.querySelector<HTMLElement>('[data-use="no"]')!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(g.root.querySelector("[data-near-edit-said]")).toBeNull();
  });
  it("says so when the write failed", async () => {
    await mount(AUTO_ROW);
    editAnswer = "failed";
    await act(async () => {
      g.root.querySelector<HTMLElement>('[data-use="no"]')!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(g.root.querySelector("[data-near-edit-said]")!.textContent).toContain("could not be written");
  });
  it("keeps the focus on the button that was tapped while the write is on", async () => {
    await mount(AUTO_ROW);
    const btn = g.root.querySelector<HTMLButtonElement>('[data-use="yes"]')!;
    btn.focus();
    await click('[data-use="yes"]');
    expect(document.activeElement).toBe(btn);
    expect(btn.disabled).toBe(false);
  });
});

describe("stops list and map", () => {
  const WITH_STOPS = `${PLACE}\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny Near | Weg 1 | 50.95000, 6.97000 | 1111 | auto |\n| Aldi Nord | Aldi Nord | | | | yes |\n| Lidl | Lidl Far | Weg 9 | 51.80000, 7.90000 | DE90001 | no |\n`;
  it("shows the stops per chain with distance, marks and the Use toggle", async () => {
    await mount(WITH_STOPS);
    const s = g.root.querySelector("[data-near-stops]")!;
    expect(s.textContent).toContain("Penny Near");
    expect(s.textContent).toMatch(/1[.,]\d km straight line/);
    expect(s.textContent).toContain("not on the route");
    expect(s.textContent).toContain("outside the radius");
    const penny = [...s.querySelectorAll("li")].find((li) => li.textContent?.includes("Penny Near"))!;
    expect(penny.querySelector('[data-use="auto"]')?.getAttribute("aria-checked")).toBe("true");
    expect(penny.querySelector('[role="radiogroup"]')?.getAttribute("aria-label")).toBe("Penny Near: use");
  });
  it("writes Use of the row that was tapped, through the stores edit", async () => {
    await mount(WITH_STOPS);
    const penny = [...g.root.querySelectorAll("[data-near-stops] li")].find((li) =>
      li.textContent?.includes("Penny Near"),
    )!;
    await act(async () => {
      penny.querySelector<HTMLElement>('[data-use="no"]')!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(edits[0]).toMatchObject({ kind: "stopUse", use: "no" });
    expect(text).toContain("| Penny | Penny Near | Weg 1 | 50.95000, 6.97000 | 1111 | no |");
  });
  it("loads no tile before Show map and mounts the map on the tap", async () => {
    await mount(WITH_STOPS);
    expect(g.root.querySelector(".rz-map")).toBeNull();
    expect(calls.tiles).toBe(0);
    await click("[data-map-show]");
    expect(g.root.querySelector(".rz-map")).not.toBeNull();
    await flush();
    expect(g.root.querySelector("[data-map-show]")).toBeNull();
  });
  it("says there are no stores yet, and offers no map without a stop that has a position", async () => {
    await mount(PLACE);
    expect(g.root.querySelector("[data-near-stops]")!.textContent).toContain("No stores yet.");
    expect(g.root.querySelector("[data-map-show]")).toBeNull();
  });
  it("keeps the manual store as the secondary button", async () => {
    await mount("# Stores\n");
    expect(g.root.querySelector('[data-add="store"]')?.textContent).toContain("Other store (prices by hand)");
  });
});
