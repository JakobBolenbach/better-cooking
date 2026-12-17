// @vitest-environment jsdom
// The "Fetch prices" bar (#238): the button, the first-run notice before the first run, progress with cancel, the summary, the stale banner.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import type { FetchState, PricesApi } from "../src/fetchProgress";
import { setLanguage } from "../src/i18n";
import { todayIso } from "../src/parse";
import { formatCatalog } from "../src/priceCatalogWrite";
import { FetchPricesBar } from "../src/ui/fetchPricesBar";
import { useGuide } from "./setupHarness";

const g = useGuide();
afterEach(() => setLanguage("en"));

const STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n";

function api(
  over: {
    state?: FetchState;
    confirmed?: boolean;
    stored?: boolean;
    auto?: boolean;
    /** A store of Lidl is in use: the first-run notice names its hosts and the size of its flyer (#676). */
    lidl?: boolean;
    mobile?: boolean;
    /** The notice also names Aldi Nord as a chain asked only for reference prices (#337). */
    reference?: boolean;
    /** The setting is on and the device has not ticked the box for reference prices yet. */
    referenceAsk?: boolean;
    /** The device said no to the box before. */
    referenceDeclined?: boolean;
    /** A store of EDEKA is in use: the notice names its host and the sentence about its terms. */
    edeka?: boolean;
    /** A store of REWE is in use: the notice names its host and the sentence about its terms. */
    rewe?: boolean;
  } = {},
) {
  let confirmed = over.confirmed ?? true;
  const state = over.state ?? { running: false, stores: [], entries: null };
  const run = vi.fn(async (_request?: unknown): Promise<void> => undefined);
  const cancel = vi.fn();
  let auto = over.auto ?? false;
  const confirm = vi.fn((on?: boolean, _ref?: boolean) => void ((confirmed = true), (auto = on === true)));
  const confirmReference = vi.fn();
  const askedWith: string[] = [];
  const setAuto = vi.fn((on: boolean) => void (auto = on));
  const confirmLidl = vi.fn();
  const api: PricesApi = {
    mobile: over.mobile === true,
    state: () => state,
    subscribe: () => () => undefined,
    run,
    cancel,
    confirmed: () => confirmed,
    confirm,
    confirmReference,
    confirmLidl,
    referenceDeclined: () => over.referenceDeclined === true,
    referenceAsk: (stores: string) => (askedWith.push(stores), over.referenceAsk === true),
    autoOn: () => confirmed && auto,
    autoStored: () => over.stored,
    setAuto,
    auto: async () => undefined,
    chainsInUse: () => [
      over.reference
        ? { name: "Aldi Nord", hosts: ["www.aldi-nord.de"], reference: true as const }
        : { name: "Aldi Nord", hosts: ["www.aldi-nord.de"] },
      ...(over.edeka ? [{ name: "EDEKA", hosts: ["www.edeka.de"] }] : []),
      ...(over.rewe ? [{ name: "REWE", hosts: ["www.rewe.de"] }] : []),
      ...(over.lidl ? [{ name: "Lidl", hosts: ["assets.leaflets.schwarz"], large: true as const }] : []),
    ],
  };
  return { api, run, cancel, confirm, confirmReference, confirmLidl, setAuto, askedWith };
}
type Fake = ReturnType<typeof api>;
const mount = (a: Fake, stores = STORES, catalogs: Record<string, string> = {}) =>
  void act(() => render(h(FetchPricesBar, { api: a.api, stores, catalogs, hint: true }), g.root));
const click = (el: Element | null | undefined): void =>
  void act(() => {
    (el as HTMLElement).click();
  });
const button = (label: string) => [...g.root.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);

describe("the Fetch prices bar", () => {
  it("a tap after the notice was confirmed starts the run", () => {
    const a = api();
    mount(a);
    expect(g.root.textContent).toContain("No prices yet for Aldi");
    click(button("Fetch prices"));
    expect(a.run).toHaveBeenCalledWith({ force: false });
  });
  it("'Fetch again' runs with force", () => {
    const a = api();
    mount(a);
    click(button("Fetch again"));
    expect(a.run).toHaveBeenCalledWith({ force: true });
  });
  it("the first tap shows hosts, size and what is sent, and runs only after the yes", () => {
    const a = api({ confirmed: false });
    mount(a);
    click(button("Fetch prices"));
    expect(a.run).not.toHaveBeenCalled();
    const text = g.root.textContent ?? "";
    expect(text).toContain("www.aldi-nord.de");
    expect(text).toContain("12 MB");
    expect(text).toContain("market");
    click(button("Got it, fetch prices"));
    expect(a.confirm).toHaveBeenCalled();
    expect(a.run).toHaveBeenCalledWith({ force: false });
  });
  it("the notice names EDEKA's host and the sentence about its terms only when a store of EDEKA is in use", () => {
    mount(api({ confirmed: false }));
    click(button("Fetch prices"));
    expect(g.root.querySelector("[data-edeka-info]")).toBeNull();
    expect(g.root.textContent).not.toContain("www.edeka.de");
    click(button("Not now"));
    const a = api({ confirmed: false, edeka: true });
    mount(a);
    click(button("Fetch prices"));
    expect(g.root.textContent).toContain("www.edeka.de");
    // The notice has its own sentence: there is nothing to switch on there, the chain is chosen already.
    const info = g.root.querySelector("[data-edeka-info]")!.textContent;
    expect(info).toContain("By confirming, you fetch the offer page of your EDEKA market on your own responsibility");
    expect(info).not.toContain("switch EDEKA on");
    expect(g.root.textContent).toContain("for EDEKA the offer page of your market");
  });
  it("the notice names REWE's host and its own sentence, without a claim about a clause, only when a store of REWE is in use", () => {
    mount(api({ confirmed: false, edeka: true }));
    click(button("Fetch prices"));
    expect(g.root.querySelector("[data-rewe-info]")).toBeNull();
    expect(g.root.textContent).not.toContain("www.rewe.de");
    click(button("Not now"));
    mount(api({ confirmed: false, rewe: true }));
    click(button("Fetch prices"));
    expect(g.root.textContent).toContain("www.rewe.de");
    expect(g.root.querySelector("[data-edeka-info]")).toBeNull();
    const info = g.root.querySelector("[data-rewe-info]")!.textContent;
    expect(info).toContain("We found no rule on automated reading in REWE's terms of use, but REWE has not agreed");
    expect(info).toContain(
      "By confirming, you query the product search of your REWE market on your own responsibility",
    );
    expect(info).toContain("one request per item.");
    expect(info).not.toContain("at most 40");
    expect(info).not.toMatch(/forbid/);
    expect(g.root.textContent).toContain("for REWE the number of your market and the name of an item per request");
  });
  it("the notice has no reference paragraph when no chain is asked for reference prices only", () => {
    mount(api({ confirmed: false }));
    click(button("Fetch prices"));
    expect(g.root.querySelector("[data-reference-notice]")).toBeNull();
  });
  it("the notice names the reference fetch to Aldi Nord, that it happens without a store of it, and that the place is not sent", () => {
    const a = api({ confirmed: false, reference: true });
    mount(a);
    click(button("Fetch prices"));
    const note = g.root.querySelector("[data-reference-notice]")?.textContent ?? "";
    expect(note).toContain("www.aldi-nord.de");
    expect(note).toContain("even when no Aldi Nord store is near you");
    expect(note).toContain("your place is not sent");
  });
  it("the notice has the box for the automatic fetch, ticked, with what it fetches and how much", () => {
    const a = api({ confirmed: false });
    mount(a);
    click(button("Fetch prices"));
    const box = g.root.querySelector<HTMLInputElement>('.rz-holen-auto input[type="checkbox"]');
    expect(box?.checked).toBe(true);
    const text = g.root.textContent ?? "";
    expect(text).toContain("Fetch prices automatically when I open the shopping plan and they are older than 1 day");
    expect(text).toContain("this week's offers when the offer week changed");
    expect(text).toContain("at most once a day, and only when something is due");
    expect(text).toContain("about 4 MB per chain and day");
    click(button("Got it, fetch prices"));
    expect(a.confirm).toHaveBeenCalledWith(true, undefined);
  });
  it("the box for reference prices is its own and starts unticked; ticking it is handed to confirm", () => {
    const a = api({ confirmed: false, reference: true });
    mount(a);
    click(button("Fetch prices"));
    const box = g.root.querySelector<HTMLInputElement>("[data-reference-box] input");
    expect(box?.checked).toBe(false);
    click(button("Got it, fetch prices"));
    expect(a.confirm).toHaveBeenCalledWith(true, false);
    const b = api({ confirmed: false, reference: true });
    mount(b);
    click(button("Fetch prices"));
    click(g.root.querySelector("[data-reference-box] input"));
    click(button("Got it, fetch prices"));
    expect(b.confirm).toHaveBeenCalledWith(true, true);
  });
  it("with the setting on (the default) the first-fetch notice offers the reference box, unticked, whatever the chains of the Stores note", () => {
    const a = api({ confirmed: false, reference: true });
    mount(a);
    click(button("Fetch prices"));
    expect(g.root.querySelector("[data-reference-notice]")).not.toBeNull();
    expect(g.root.querySelector<HTMLInputElement>("[data-reference-box] input")?.checked).toBe(false);
  });
  it("a device that confirmed before is asked about the new host alone, and nothing runs before the answer", () => {
    const a = api({ confirmed: true, reference: true, referenceAsk: true });
    mount(a);
    click(button("Fetch prices"));
    expect(a.run).not.toHaveBeenCalled();
    expect(g.root.querySelector("[data-reference-notice]")?.textContent).toContain("www.aldi-nord.de");
    expect(g.root.textContent).not.toContain("12 MB");
    click(g.root.querySelector("[data-reference-box] input"));
    click(button("Got it, fetch prices"));
    expect(a.confirmReference).toHaveBeenCalledWith(true);
    expect(a.confirm).not.toHaveBeenCalled();
    expect(a.run).toHaveBeenCalledWith({ force: false });
  });
  it("on the second notice 'No reference prices' declines only them (remembered) and the fetch still runs", () => {
    const a = api({ confirmed: true, reference: true, referenceAsk: true });
    mount(a);
    click(button("Fetch prices"));
    click(button("No reference prices"));
    expect(a.confirmReference).toHaveBeenCalledWith(false);
    expect(a.run).toHaveBeenCalledWith({ force: false });
  });
  it("a device that declined is not asked at the tap and gets a way back in the menu; the Allow button saves a yes (no box) and starts no fetch", () => {
    const a = api({ confirmed: true, reference: true, referenceAsk: false, referenceDeclined: true });
    mount(a);
    click(button("Allow reference prices from Aldi Nord"));
    expect(a.run).not.toHaveBeenCalled();
    expect(g.root.querySelector("[data-reference-notice]")).not.toBeNull();
    expect(g.root.querySelector("[data-reference-box]")).toBeNull();
    expect(g.root.querySelector("input[type=checkbox]")).toBeNull();
    click(button("Allow reference prices"));
    expect(a.confirmReference).toHaveBeenCalledWith(true);
    expect(a.run).not.toHaveBeenCalled();
    expect(g.root.querySelector("[data-reference-notice]")).toBeNull();
  });
  it("on the way back Cancel closes the notice: nothing is saved and no fetch starts", () => {
    const a = api({ confirmed: true, reference: true, referenceAsk: false, referenceDeclined: true });
    mount(a);
    click(button("Allow reference prices from Aldi Nord"));
    click(button("Cancel"));
    expect(a.run).not.toHaveBeenCalled();
    expect(a.confirmReference).not.toHaveBeenCalled();
    expect(g.root.querySelector("[data-reference-notice]")).toBeNull();
  });
  it("asks the service with the Stores note: a store of Aldi Nord in use (no reference chain) runs at once", () => {
    const a = api({ confirmed: true, reference: false, referenceAsk: false });
    mount(a);
    click(button("Fetch prices"));
    expect(a.askedWith).toEqual([STORES]);
    expect(g.root.querySelector("[data-reference-box]")).toBeNull();
    expect(a.run).toHaveBeenCalledWith({ force: false });
  });
  it("a confirmed device with the answer already given runs at once", () => {
    const a = api({ confirmed: true, reference: true, referenceAsk: false });
    mount(a);
    click(button("Fetch prices"));
    expect(a.run).toHaveBeenCalledWith({ force: false });
  });
  it("an explicit Off stored on this device stays Off in the notice; an explicit On stays On", () => {
    for (const stored of [false, true]) {
      const a = api({ confirmed: false, stored });
      mount(a);
      click(button("Fetch prices"));
      expect(g.root.querySelector<HTMLInputElement>('.rz-holen-auto input[type="checkbox"]')?.checked).toBe(stored);
      click(button("Got it, fetch prices"));
      expect(a.confirm).toHaveBeenCalledWith(stored, undefined);
      void act(() => {
        render(null, g.root);
      });
    }
  });
  it("names a chain whose markets are all out of its list and points to Where do you shop?", () => {
    const stores =
      "# Stores\n\n## Penny\n- Chain: penny\n- Market: 555555 · Penny, Weg 9, 50667 Köln\n- Region: 12A-03-45\n";
    const note = formatCatalog(
      {
        header: {
          chain: "penny",
          market: "555555",
          region: "12A-03-45",
          // Today, not a fixed day: the markets are skipped for 7 days from the day they were missing (a fixed day ran out on 2026-12-08).
          attempt: { day: todayIso(), result: "unlisted" },
          unlisted: [{ id: "555555", day: todayIso() }],
          sources: [],
          misses: [],
        },
        offers: [],
        regular: [],
      },
      "Penny",
      "en",
    );
    mount(api(), stores, { penny: note });
    expect(g.root.textContent).toContain(
      "Penny: the markets are not in the chain's list any more (looked at again after 7 days, or with “Fetch again”). Search for stores near you under “Where do you shop?” and take one of the chain.",
    );
    expect(g.root.querySelector(".rz-holen-alt")).toBeNull();
    expect(g.root.textContent).not.toContain("out of date");
  });
  it("names a store the automatic fetch is paused for, with the day, while the automatic fetch is on", () => {
    const stores =
      "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n";
    const aldi = formatCatalog(
      {
        header: {
          chain: "aldi-nord",
          format: "chain",
          fetched: "2026-12-01T10:00",
          week: { from: "2026-11-30", until: "2026-12-06" },
          attempt: { day: todayIso(), result: "blocked" },
          sources: [],
          misses: [],
        },
        offers: [],
        regular: [],
      },
      "Aldi",
      "en",
    );
    mount(api({ auto: true }), stores, { "aldi-nord": aldi });
    expect(g.root.textContent).toContain("Not fetched automatically for now");
    expect(g.root.textContent).toContain("Aldi Nord (");
    mount(api({ auto: false }), stores, { "aldi-nord": aldi });
    expect(g.root.textContent).not.toContain("Not fetched automatically for now");
  });
  it("an unticked box confirms without the automatic fetch", () => {
    const a = api({ confirmed: false });
    mount(a);
    click(button("Fetch prices"));
    click(g.root.querySelector(".rz-holen-auto input"));
    click(button("Got it, fetch prices"));
    expect(a.confirm).toHaveBeenCalledWith(false, undefined);
    expect(a.api.autoOn()).toBe(false);
  });
  it("after the notice the switch of this device is in the bar and turns it off", () => {
    const a = api({ confirmed: false });
    mount(a);
    expect(g.root.querySelector(".rz-holen-auto")).toBeNull();
    click(button("Fetch prices"));
    click(button("Got it, fetch prices"));
    void act(() => render(h(FetchPricesBar, { api: a.api, stores: STORES, catalogs: {}, hint: true }), g.root));
    const box = g.root.querySelector<HTMLInputElement>(".rz-holen-auto input");
    expect(box?.checked).toBe(true);
    click(box);
    expect(a.setAuto).toHaveBeenCalledWith(false);
    expect(g.root.querySelector<HTMLInputElement>(".rz-holen-auto input")?.checked).toBe(false);
  });
  it("'Not now' closes the notice and runs nothing", () => {
    const a = api({ confirmed: false });
    mount(a);
    click(button("Fetch prices"));
    click(button("Not now"));
    expect(a.run).not.toHaveBeenCalled();
    expect(button("Fetch prices")).toBeTruthy();
  });
  it("shows progress per store with a cancel while a run is on", () => {
    const a = api({
      state: { running: true, stores: [{ id: "aldi", name: "Aldi", step: "offers" }], entries: null },
    });
    mount(a);
    expect(g.root.textContent).toContain("Aldi");
    expect(g.root.textContent).toContain("offers …");
    expect(button("Fetch prices")).toBeUndefined();
    click(button("Cancel"));
    expect(a.cancel).toHaveBeenCalled();
  });
  it("shows the summary of the last run", () => {
    const a = api({
      state: {
        running: false,
        stores: [],
        entries: [{ name: "Aldi Nord", outcome: { status: "ok", products: [], urls: [] }, offers: 306, regular: 14 }],
      },
    });
    mount(a);
    expect(g.root.textContent).toContain("Aldi Nord: 306 offers, 14 regular prices ✓");
  });
  it("says so on the Stores page when no store has a chain, and shows nothing without the hint", () => {
    mount(api(), "# Stores\n\n## Lidl\n");
    expect(g.root.textContent).toContain("Better Cooking fetches prices per chain");
    void act(() => render(h(FetchPricesBar, { api: api().api, stores: "# Stores\n\n## Lidl\n" }), g.root));
    expect(g.root.textContent).toBe("");
  });
  it("names the past week in the banner", () => {
    const stale = `---
better-cooking: fetched-prices
chain: aldi-nord
fetched: 2020-01-01
week: 2020-01-01..2020-01-07
offers: 0
regular: 0
---
# Aldi

## Offers

| Product | Price | From | Until | Id |
| --- | --- | --- | --- | --- |

## Regular prices

| Product | Price | Seen | Kind | Id |
| --- | --- | --- | --- | --- |
`;
    mount(api(), STORES, { "aldi-nord": stale });
    expect(g.root.textContent).toContain("Offers of 1 Jan–7 Jan · new week since");
  });

  it("a store search that changes an answer (the Stores note stays) draws the bar again (issue #610)", () => {
    const front = "---\nplace: Köln\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n# Stores\n";
    const refNote = formatCatalog(
      {
        header: { chain: "aldi-nord", format: "chain", reference: true, sources: [], misses: [] },
        offers: [],
        regular: [],
      },
      "Aldi Nord",
      "en",
    );
    let state: "failed" | "none" = "failed";
    let version = 0;
    const listeners = new Set<() => void>();
    const a = api();
    const watched: PricesApi = {
      ...a.api,
      searches: () => ({ "aldi-nord": state }),
      searchVersion: () => version,
      watchSearches: (fn) => (listeners.add(fn), () => void listeners.delete(fn)),
    };
    void act(() =>
      render(
        h(FetchPricesBar, { api: watched, stores: front, catalogs: { "aldi-nord": refNote }, hint: true }),
        g.root,
      ),
    );
    // Aldi Nord is chain-wide (its search failed) and holds only a reference note: its offers are due.
    expect(g.root.textContent).toContain("Offers are out of date");
    // A later search reads the chain completely and finds no store: the chain is no target, the note and the props are the same.
    state = "none";
    version++;
    void act(() => listeners.forEach((fn) => fn()));
    expect(g.root.textContent).not.toContain("Offers are out of date");
  });

  describe("the Lidl flyer comes with the normal fetch (#676)", () => {
    const LIDL =
      "# Stores\n\n## Lidl\n- Chain: lidl\n- Market: DE90001 · Lidl, Weg 1, 12345 Musterstadt\n- Region: 901\n";
    const running = (extra: Partial<FetchState> = {}): FetchState => ({
      running: true,
      stores: [{ id: "lidl", name: "Lidl", step: "flyer", since: Date.now() - 12_000, mb: 75 }],
      entries: null,
      ...extra,
    });
    it("has no button and no question of its own: the normal button fetches it", () => {
      const a = api();
      mount(a, LIDL);
      expect(button("Fetch prices")).toBeTruthy();
      expect(button("Fetch the Lidl flyer")).toBeUndefined();
      expect(g.root.textContent).not.toContain("never by itself");
      click(button("Fetch prices"));
      expect(a.run).toHaveBeenCalledWith({ force: false });
    });
    it("names the size the flyer states and counts the seconds while it downloads", () => {
      mount(api({ state: running() }), LIDL);
      expect(g.root.textContent).toContain("Lidl flyer (75 MB) …");
      expect(g.root.textContent).toMatch(/1[2-3] s/);
      expect(g.root.querySelector("[data-lidl-note]")).toBeNull();
    });
    it("says once, without a question, that it comes with the normal fetch, and on a computer has no word about memory", () => {
      mount(api({ state: running({ lidlNote: true }) }), LIDL);
      const text = g.root.querySelector("[data-lidl-note]")?.textContent ?? "";
      expect(text).toBe("The Lidl flyer now comes with the normal price fetch, about 70 to 85 MB a week.");
      expect(g.root.textContent).not.toContain("memory");
      expect(button("Cancel")).toBeTruthy();
      expect([...g.root.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Cancel"]);
    });
    it("on a phone or tablet the line adds the word about memory", () => {
      mount(api({ mobile: true, state: running({ lidlNote: true }) }), LIDL);
      expect(g.root.querySelector("[data-lidl-note]")?.textContent).toBe(
        "The Lidl flyer now comes with the normal price fetch, about 70 to 85 MB a week. Needs a lot of memory (about 0.5 GB). More reliable on a computer. Use Wi-Fi.",
      );
    });
    it("stays under the summary after the run until the next one", () => {
      const entries = [
        { name: "Lidl", outcome: { status: "ok" as const, products: [], urls: [] }, offers: 306, regular: 0 },
      ];
      mount(api({ state: { running: false, stores: [], entries, lidlNote: true } }), LIDL);
      expect(g.root.querySelector("[data-lidl-note]")).toBeTruthy();
      expect(g.root.textContent).toContain("Lidl: 306 offers");
    });
    it("is in German too", () => {
      setLanguage("de");
      mount(api({ mobile: true, state: running({ lidlNote: true }) }), LIDL);
      expect(g.root.textContent).toContain("Lidl-Prospekt (75 MB) …");
      expect(g.root.querySelector("[data-lidl-note]")?.textContent).toBe(
        "Der Lidl-Prospekt kommt jetzt mit dem normalen Preisholen, etwa 70 bis 85 MB je Woche. Braucht viel Arbeitsspeicher (etwa 0,5 GB). Am Computer zuverlässiger. Im WLAN laden.",
      );
    });
    it("the first-run notice names Lidl's hosts and the size, and its yes tells the device (no line later)", () => {
      const a = api({ confirmed: false, lidl: true });
      mount(a, LIDL);
      click(button("Fetch prices"));
      const text = g.root.textContent ?? "";
      expect(text).toContain("assets.leaflets.schwarz");
      expect(g.root.querySelector("[data-lidl-size]")?.textContent).toContain("about 70 to 85 MB a week");
      expect(g.root.querySelector("[data-lidl-size]")?.textContent).not.toContain("memory");
      click(button("Got it, fetch prices"));
      expect(a.confirmLidl).toHaveBeenCalledTimes(1);
    });
    it("the first-run notice of a plan without Lidl has no sentence about it and does not tell the device", () => {
      const a = api({ confirmed: false });
      mount(a);
      click(button("Fetch prices"));
      expect(g.root.querySelector("[data-lidl-size]")).toBeNull();
      click(button("Got it, fetch prices"));
      expect(a.confirmLidl).not.toHaveBeenCalled();
    });
    it("on a phone the notice adds the word about memory", () => {
      mount(api({ confirmed: false, lidl: true, mobile: true }), LIDL);
      click(button("Fetch prices"));
      expect(g.root.querySelector("[data-lidl-size]")?.textContent).toContain("Needs a lot of memory");
    });
  });
});

describe("the hint for a chain that cannot be measured", () => {
  const IDLE = STORES.replace("| yes |", "| auto |");
  it("asks for the place, never to set the row to yes, and offers the button to the place block when the page has one", () => {
    const a = api();
    const onPlace = vi.fn();
    void act(() => render(h(FetchPricesBar, { api: a.api, stores: IDLE, catalogs: {}, hint: true, onPlace }), g.root));
    const text = g.root.textContent ?? "";
    expect(text).toContain("Aldi Nord: no place to measure from is set");
    expect(text).toContain("Enter your place");
    expect(text).not.toMatch(/“yes”/);
    click(button("Enter your place"));
    expect(onPlace).toHaveBeenCalledTimes(1);
  });
  it("without a place block on the page there is no button", () => {
    mount(api(), IDLE);
    expect(button("Enter your place")).toBeUndefined();
  });
});
