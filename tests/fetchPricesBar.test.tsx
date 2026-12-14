// @vitest-environment jsdom
// The "Fetch prices" bar (#238): the button, the first-run notice before the first run, progress with cancel, the summary, the stale banner.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import type { FetchState, LargeSize, PricesApi } from "../src/fetchProgress";
import { setLanguage } from "../src/i18n";
import { todayIso } from "../src/parse";
import { formatCatalog } from "../src/priceCatalogWrite";
import { FetchPricesBar } from "../src/ui/fetchPricesBar";
import type { CatalogHeader } from "../src/priceCatalogHeader";
import { parseStoresNote } from "../src/storesNote";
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
    /** What the small documents of the Lidl flyer say (the question names it); 83 MB by default. */
    size?: LargeSize;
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
  const largeSize = vi.fn(
    async (store: string): Promise<LargeSize> =>
      over.size ?? { kind: "size", mb: 83, second: false, store, slug: "flyer" },
  );
  const api: PricesApi = {
    mobile: over.mobile === true,
    largeSize,
    state: () => state,
    subscribe: () => () => undefined,
    run,
    cancel,
    confirmed: () => confirmed,
    confirm,
    confirmReference,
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
    ],
  };
  return { api, run, cancel, confirm, confirmReference, setAuto, largeSize, askedWith };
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
    expect(info).toContain("one request per ingredient.");
    expect(info).not.toContain("at most 40");
    expect(info).not.toMatch(/forbid/);
    expect(g.root.textContent).toContain(
      "for REWE the number of your market and the name of an ingredient per request",
    );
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

  describe("the Lidl flyer", () => {
    const LIDL =
      "# Stores\n\n## Lidl\n- Chain: lidl\n- Market: DE90001 · Lidl, Weg 1, 12345 Musterstadt\n- Region: 901\n";
    const FIRST = "Fetch the Lidl flyer";
    const AGAIN = "Read the flyer again";
    /** A tap and the read of the size that follows it. */
    const tapAsync = async (label: string): Promise<void> => {
      click(button(label));
      await act(async () => undefined);
    };
    it("has a button of its own; the normal button is not there for it", () => {
      const a = api();
      mount(a, LIDL);
      expect(button(FIRST)).toBeTruthy();
      expect(button("Fetch prices")).toBeUndefined();
      expect(g.root.textContent).toContain("never by itself");
      expect(g.root.textContent).not.toContain("still need a market");
    });
    it("the first tap reads the size and downloads nothing; the question names the size the flyer states, that nothing is stored and what is sent, and runs only after the yes", async () => {
      const a = api();
      mount(a, LIDL);
      click(button(FIRST));
      expect(g.root.textContent).toContain("Reading the size of the flyer");
      await act(async () => undefined);
      expect(a.largeSize).toHaveBeenCalledTimes(1);
      expect(a.run).not.toHaveBeenCalled();
      const text = g.root.textContent ?? "";
      expect(text).toContain("a PDF of 83 MB");
      expect(text).toContain("not stored anywhere");
      expect(text).toContain("www.lidl.de");
      expect(text).toContain("assets.leaflets.schwarz");
      expect(text).toContain("download button");
      click(button("Yes, download the flyer (83 MB)"));
      expect(a.run).toHaveBeenCalledWith({ large: "lidl", flyer: "flyer" });
    });
    it("a flyer that states no size, one over the limit, no flyer and a failed read give no question and no download", async () => {
      const kinds: LargeSize["kind"][] = ["unsized", "tooLarge", "none", "unreadable", "error", "busy"];
      const said = [
        "does not state how big",
        "over the size limit",
        "lists no flyer",
        "could not be read",
        "could not be read",
        "still running",
      ];
      for (const [i, kind] of kinds.entries()) {
        const a = api({ size: { kind } as LargeSize });
        mount(a, LIDL);
        await tapAsync(FIRST);
        expect(g.root.textContent).toContain(said[i]);
        expect([...g.root.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Close"]);
        expect(a.run).not.toHaveBeenCalled();
        void act(() => render(null, g.root));
      }
    });
    it("a flyer that is spent for today says why before any question", async () => {
      const a = api({ size: { kind: "spent", why: "body" } });
      mount(a, LIDL);
      await tapAsync(FIRST);
      expect(g.root.textContent).toContain("arrived today already");
      expect(button("Yes, download the flyer (83 MB)")).toBeUndefined();
    });
    it("names 'up to 2 downloads' in the question when a transfer of today ended without the file", async () => {
      const a = api({ size: { kind: "size", mb: 75, second: true, store: "lidl", slug: "flyer" } });
      mount(a, LIDL);
      await tapAsync(FIRST);
      expect(g.root.textContent).toContain("up to 2 downloads today");
      expect(button("Yes, download the flyer (75 MB)")).toBeTruthy();
    });
    it("'Not now' downloads nothing", async () => {
      const a = api();
      mount(a, LIDL);
      await tapAsync(FIRST);
      click(button("Not now"));
      expect(a.run).not.toHaveBeenCalled();
      expect(button(FIRST)).toBeTruthy();
    });
    it("cancelling while the size is read stops the read and a late answer does not open a question", async () => {
      const a = api();
      let answer: (v: LargeSize) => void = () => undefined;
      a.largeSize.mockImplementation(() => new Promise<LargeSize>((resolve) => (answer = resolve)));
      mount(a, LIDL);
      click(button(FIRST));
      click(button("Not now"));
      expect(a.cancel).toHaveBeenCalled();
      answer({ kind: "size", mb: 83, second: false, store: "lidl", slug: "flyer" });
      await act(async () => undefined);
      expect(button("Yes, download the flyer (83 MB)")).toBeUndefined();
      expect(button(FIRST)).toBeTruthy();
    });
    it("on a phone or tablet the button is there like on a computer, and the question adds the word about memory before the yes", async () => {
      const a = api({ mobile: true });
      mount(a, LIDL);
      expect(g.root.textContent).not.toContain("only on a computer");
      await tapAsync(FIRST);
      const text = g.root.textContent ?? "";
      expect(text).toContain("a PDF of 83 MB");
      expect(text).toContain("Needs a lot of memory (about 0.5 GB). More reliable on a computer. Use Wi-Fi.");
      expect(a.run).not.toHaveBeenCalled();
      click(button("Yes, download the flyer (83 MB)"));
      expect(a.run).toHaveBeenCalledWith({ large: "lidl", flyer: "flyer" });
    });
    it("on a computer the question has no word about memory", async () => {
      const a = api();
      mount(a, LIDL);
      await tapAsync(FIRST);
      expect(g.root.textContent).not.toContain("memory");
    });
    it("shows the download and the seconds while it runs", () => {
      const a = api({
        state: {
          running: true,
          stores: [{ id: "lidl", name: "Lidl", step: "flyer", since: Date.now() - 12_000 }],
          entries: null,
        },
      });
      mount(a, LIDL);
      expect(g.root.textContent).toContain("downloading the flyer");
      expect(g.root.textContent).toMatch(/1[2-3] s/);
    });
    it("is in German too", async () => {
      setLanguage("de");
      const a = api();
      mount(a, LIDL);
      await tapAsync("Lidl-Prospekt holen");
      expect(g.root.textContent).toContain("eine PDF-Datei von 83 MB");
      expect(button("Ja, Prospekt laden (83 MB)")).toBeTruthy();
      void act(() => render(null, g.root));
      mount(api({ mobile: true }), LIDL);
      await tapAsync("Lidl-Prospekt holen");
      expect(g.root.textContent).toContain(
        "Braucht viel Arbeitsspeicher (etwa 0,5 GB). Am Computer zuverlässiger. Im WLAN laden.",
      );
    });
    describe("reading it again", () => {
      // Today is pinned: the bar derives the flyer's week from its id and compares it with today.
      beforeEach(() => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date(2026, 11, 2, 12));
      });
      afterEach(() => vi.useRealTimers());
      const CURRENT = "aktionsprospekt-30-11-2026-05-12-2026-reg901";
      const LAST = "aktionsprospekt-23-11-2026-28-11-2026-reg901";
      const note = (extra: Partial<CatalogHeader>) =>
        formatCatalog(
          {
            header: {
              chain: "lidl",
              market: "DE90001",
              region: "901",
              sources: [],
              misses: [],
              parser: "lidl@1",
              attempt: { day: "2026-12-01", result: "ok" },
              ...extra,
            },
            offers: [],
            regular: [],
          },
          "Store",
          "en",
        );
      const mountWith = (a: Fake, extra: Partial<CatalogHeader>) => {
        const ids = parseStoresNote(LIDL).stores.map((x) => x.id);
        mount(a, LIDL, Object.fromEntries(ids.map((id) => [id, note(extra)])));
      };
      const readLastWeek = {
        flyer: LAST,
        tried: `${LAST}@lidl@1`,
        fetched: "2026-11-25T09:00",
        week: { from: "2026-11-23", until: "2026-11-28" },
      };

      it("is not offered before a flyer was read", () => {
        mount(api(), LIDL);
        expect(button(AGAIN)).toBeUndefined();
      });
      it("is offered once this week's flyer was read and gave no usable offers; it is the only button, asks the same question with the real size, and runs with `large` and `force`", async () => {
        const a = api();
        mountWith(a, { tried: `${CURRENT}@lidl@1` });
        expect(button(FIRST)).toBeUndefined();
        await tapAsync(AGAIN);
        expect(a.run).not.toHaveBeenCalled();
        expect(g.root.textContent).toContain("a PDF of 83 MB");
        click(button("Yes, download the flyer (83 MB)"));
        expect(a.run).toHaveBeenCalledWith({ large: "lidl", flyer: "flyer", force: true });
      });
      it("never shows two buttons: with a flyer of this week read and not accepted there is no second 70 MB button and no wrong hint", () => {
        mountWith(api(), { tried: `${CURRENT}@lidl@1` });
        const labels = [...g.root.querySelectorAll("button")].map((b) => b.textContent);
        expect(labels).toEqual([AGAIN]);
        expect(g.root.textContent).not.toContain("The flyer of this week is read already");
      });
      it("in a new week only the first button is there, with no second button and no hint about a flyer read already", async () => {
        const a = api();
        mountWith(a, readLastWeek);
        expect(button(AGAIN)).toBeUndefined();
        expect(g.root.textContent).not.toContain("read already");
        await tapAsync(FIRST);
        click(button("Yes, download the flyer (83 MB)"));
        expect(a.run).toHaveBeenCalledWith({ large: "lidl", flyer: "flyer" });
      });
      it("on the day it was read and not accepted there is no button at all, only the line that a new try is possible tomorrow", () => {
        mountWith(api(), { tried: `${CURRENT}@lidl@1`, attempt: { day: "2026-12-02", result: "ok" } });
        expect([...g.root.querySelectorAll("button")]).toHaveLength(0);
        expect(g.root.textContent).toContain("A new try is possible tomorrow");
      });
      it("is in German too", () => {
        setLanguage("de");
        mountWith(api(), { tried: `${CURRENT}@lidl@1` });
        expect(button("Prospekt neu laden")).toBeTruthy();
      });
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
