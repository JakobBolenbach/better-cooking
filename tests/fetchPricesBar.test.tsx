// @vitest-environment jsdom
// The "Fetch prices" bar (#238): the button, the first-run notice before the first run, progress with cancel, the summary, the stale banner.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import type { FetchState, PricesApi } from "../src/fetchProgress";
import { setLanguage } from "../src/i18n";
import { todayIso } from "../src/parse";
import { formatCatalog } from "../src/priceCatalogWrite";
import { FetchPricesBar } from "../src/ui/fetchPricesBar";
import type { CatalogHeader } from "../src/priceCatalogHeader";
import { parseStoresNote } from "../src/storesNote";
import { useGuide } from "./setupHarness";

const g = useGuide();
afterEach(() => setLanguage("en"));

const STORES = "# Stores\n\n## Aldi\n- Chain: aldi-nord\n";

function api(over: { state?: FetchState; confirmed?: boolean; stored?: boolean; auto?: boolean } = {}) {
  let confirmed = over.confirmed ?? true;
  const state = over.state ?? { running: false, stores: [], entries: null };
  const run = vi.fn(async (_request?: unknown): Promise<void> => undefined);
  const cancel = vi.fn();
  let auto = over.auto ?? false;
  const confirm = vi.fn((on?: boolean) => void ((confirmed = true), (auto = on === true)));
  const setAuto = vi.fn((on: boolean) => void (auto = on));
  const api: PricesApi = {
    state: () => state,
    subscribe: () => () => undefined,
    run,
    cancel,
    confirmed: () => confirmed,
    confirm,
    autoOn: () => confirmed && auto,
    autoStored: () => over.stored,
    setAuto,
    auto: async () => undefined,
    chainsInUse: () => [{ name: "Aldi Nord", hosts: ["www.aldi-nord.de"] }],
  };
  return { api, run, cancel, confirm, setAuto };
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
    expect(text).toContain("about 4 MB per store and day");
    click(button("Got it, fetch prices"));
    expect(a.confirm).toHaveBeenCalledWith(true);
  });
  it("an explicit Off stored on this device stays Off in the notice; an explicit On stays On", () => {
    for (const stored of [false, true]) {
      const a = api({ confirmed: false, stored });
      mount(a);
      click(button("Fetch prices"));
      expect(g.root.querySelector<HTMLInputElement>('.rz-holen-auto input[type="checkbox"]')?.checked).toBe(stored);
      click(button("Got it, fetch prices"));
      expect(a.confirm).toHaveBeenCalledWith(stored);
      void act(() => {
        render(null, g.root);
      });
    }
  });
  it("names a store whose market is not in the list and points to Find stores", () => {
    const stores =
      "# Stores\n\n## Penny\n- Chain: penny\n- Market: 555555 · Penny, Weg 9, 50667 Köln\n- Region: 12A-03-45\n";
    const note = formatCatalog(
      {
        header: {
          chain: "penny",
          market: "555555",
          region: "12A-03-45",
          attempt: { day: "2026-12-01", result: "unlisted" },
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
      "Penny: market not in the chain's list any more. Remove the store on Stores & prices and add a market with “Find stores”",
    );
    expect(g.root.querySelector(".rz-holen-alt")).toBeNull();
    expect(g.root.textContent).not.toContain("out of date");
  });
  it("names a store the automatic fetch is paused for, with the day, while the automatic fetch is on", () => {
    const stores = "# Stores\n\n## Aldi\n- Chain: aldi-nord\n";
    const aldi = formatCatalog(
      {
        header: {
          chain: "aldi-nord",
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
    mount(api({ auto: true }), stores, { aldi });
    expect(g.root.textContent).toContain("Not fetched automatically for now");
    expect(g.root.textContent).toContain("Aldi (");
    mount(api({ auto: false }), stores, { aldi });
    expect(g.root.textContent).not.toContain("Not fetched automatically for now");
  });
  it("an unticked box confirms without the automatic fetch", () => {
    const a = api({ confirmed: false });
    mount(a);
    click(button("Fetch prices"));
    click(g.root.querySelector(".rz-holen-auto input"));
    click(button("Got it, fetch prices"));
    expect(a.confirm).toHaveBeenCalledWith(false);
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
    expect(g.root.textContent).toContain("Tap “Find stores”");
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
    mount(api(), STORES, { aldi: stale });
    expect(g.root.textContent).toContain("Offers of 1 Jan–7 Jan · new week since");
  });

  describe("the Lidl flyer", () => {
    const LIDL =
      "# Stores\n\n## Lidl Musterstadt\n- Chain: lidl\n- Market: DE90001 · Lidl, Weg 1, 12345 Musterstadt\n- Region: 901\n";
    it("has a button of its own that names the size; the normal button is not there for it", () => {
      const a = api();
      mount(a, LIDL);
      expect(button("Fetch the Lidl flyer (about 70 MB)")).toBeTruthy();
      expect(button("Fetch prices")).toBeUndefined();
      expect(g.root.textContent).toContain("never by itself");
      expect(g.root.textContent).not.toContain("still need a market");
    });
    it("asks before the download, with the size, that nothing is stored and what is sent, and runs only after the yes", () => {
      const a = api();
      mount(a, LIDL);
      click(button("Fetch the Lidl flyer (about 70 MB)"));
      expect(a.run).not.toHaveBeenCalled();
      const text = g.root.textContent ?? "";
      expect(text).toContain("about 70 MB");
      expect(text).toContain("not stored anywhere");
      expect(text).toContain("www.lidl.de");
      expect(text).toContain("assets.leaflets.schwarz");
      expect(text).toContain("download button");
      click(button("Yes, download the flyer (70 MB)"));
      expect(a.run).toHaveBeenCalledWith({ large: true });
    });
    it("'Not now' downloads nothing", () => {
      const a = api();
      mount(a, LIDL);
      click(button("Fetch the Lidl flyer (about 70 MB)"));
      click(button("Not now"));
      expect(a.run).not.toHaveBeenCalled();
      expect(button("Fetch the Lidl flyer (about 70 MB)")).toBeTruthy();
    });
    it("shows the download and the seconds while it runs", () => {
      const a = api({
        state: {
          running: true,
          stores: [{ id: "lidl", name: "Lidl Musterstadt", step: "flyer", since: Date.now() - 12_000 }],
          entries: null,
        },
      });
      mount(a, LIDL);
      expect(g.root.textContent).toContain("downloading the flyer");
      expect(g.root.textContent).toMatch(/1[2-3] s/);
    });
    it("is in German too", () => {
      setLanguage("de");
      const a = api();
      mount(a, LIDL);
      expect(button("Lidl-Prospekt holen (ca. 70 MB)")).toBeTruthy();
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
      const AGAIN = "Read the flyer again (about 70 MB)";
      const FIRST = "Fetch the Lidl flyer (about 70 MB)";
      const mountWith = (a: Fake, extra: Partial<CatalogHeader>) => {
        const ids = parseStoresNote(LIDL).stores.map((x) => x.id);
        mount(a, LIDL, Object.fromEntries(ids.map((id) => [id, note(extra)])));
      };
      const readLastWeek = {
        flyer: LAST,
        fetched: "2026-11-25T09:00",
        week: { from: "2026-11-23", until: "2026-11-28" },
      };
      const readThisWeek = {
        flyer: CURRENT,
        fetched: "2026-12-01T09:00",
        week: { from: "2026-11-30", until: "2026-12-05" },
      };

      it("is not offered before a flyer was read", () => {
        mount(api(), LIDL);
        expect(button(AGAIN)).toBeUndefined();
      });
      it("is offered once this week's flyer was read, asks the same question with the size, and runs with `large` and `force`", () => {
        const a = api();
        mountWith(a, { tried: `${CURRENT}@lidl@1` });
        click(button(AGAIN));
        expect(a.run).not.toHaveBeenCalled();
        expect(g.root.textContent).toContain("about 70 MB");
        click(button("Yes, download the flyer (70 MB)"));
        expect(a.run).toHaveBeenCalledWith({ large: true, force: true });
      });
      it("with this week's offers in the note there is only the second button (the first would say nothing new), and its hint is true", () => {
        mountWith(api(), readThisWeek);
        expect(button(FIRST)).toBeUndefined();
        expect(button(AGAIN)).toBeTruthy();
        expect(g.root.textContent).toContain("The flyer of this week was read already");
      });
      it("in a new week only the first button is there, with no second 70 MB button and no hint about a flyer read already", () => {
        const a = api();
        mountWith(a, { ...readLastWeek, tried: `${LAST}@lidl@1` });
        expect(button(AGAIN)).toBeUndefined();
        expect(g.root.textContent).not.toContain("read already");
        click(button(FIRST));
        click(button("Yes, download the flyer (70 MB)"));
        expect(a.run).toHaveBeenCalledWith({ large: true });
      });
      it("on the day it was read there is no button at all, only the line that it is read", () => {
        mountWith(api(), {
          ...readThisWeek,
          fetched: "2026-12-02T09:00",
          attempt: { day: "2026-12-02", result: "ok" },
        });
        expect(button(FIRST)).toBeUndefined();
        expect(button(AGAIN)).toBeUndefined();
        expect(g.root.textContent).toContain("The flyer of this week is read already.");
      });
      it("the first button still runs without `force` when a flyer of a past week is in the note", () => {
        const a = api();
        mountWith(a, readLastWeek);
        click(button(FIRST));
        click(button("Yes, download the flyer (70 MB)"));
        expect(a.run).toHaveBeenCalledWith({ large: true });
      });
      it("is in German too", () => {
        setLanguage("de");
        mountWith(api(), { tried: `${CURRENT}@lidl@1` });
        expect(button("Prospekt neu laden (ca. 70 MB)")).toBeTruthy();
      });
      it("names 'up to 2 downloads' in the question when a transfer of today ended without the file", () => {
        const a = api();
        a.api.largeRepeat = () => true;
        mount(a, LIDL);
        click(button(FIRST));
        expect(g.root.textContent).toContain("up to 2 downloads today");
      });
    });
    it("names the memory use on a phone in the question, and not on a computer", () => {
      const phone = { ...api().api, mobile: true } as PricesApi;
      void act(() => render(h(FetchPricesBar, { api: phone, stores: LIDL, catalogs: {} }), g.root));
      click(button("Fetch the Lidl flyer (about 70 MB)"));
      expect(g.root.textContent).toContain("needs a lot of memory");
      void act(() => render(null, g.root));
      mount(api(), LIDL);
      click(button("Fetch the Lidl flyer (about 70 MB)"));
      expect(g.root.textContent).not.toContain("needs a lot of memory");
    });
  });
});
