// @vitest-environment jsdom
// The "Fetch prices" bar (#238): the button, the first-run notice before the first run, progress with cancel, the summary, the stale banner.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import type { FetchState, PricesApi } from "../src/fetchProgress";
import { setLanguage } from "../src/i18n";
import { FetchPricesBar } from "../src/ui/fetchPricesBar";
import type { CatalogHeader } from "../src/priceCatalogHeader";
import { formatCatalog } from "../src/priceCatalogWrite";
import { parseStoresNote } from "../src/storesNote";
import { useGuide } from "./setupHarness";

const g = useGuide();
afterEach(() => setLanguage("en"));

const STORES = "# Stores\n\n## Aldi\n- Chain: aldi-nord\n";

function api(over: { state?: FetchState; confirmed?: boolean } = {}) {
  let confirmed = over.confirmed ?? true;
  const state = over.state ?? { running: false, stores: [], entries: null };
  const run = vi.fn(async (_request?: unknown): Promise<void> => undefined);
  const cancel = vi.fn();
  const confirm = vi.fn(() => void (confirmed = true));
  const api: PricesApi = {
    state: () => state,
    subscribe: () => () => undefined,
    run,
    cancel,
    confirmed: () => confirmed,
    confirm,
    chainsInUse: () => [{ name: "Aldi Nord", hosts: ["www.aldi-nord.de"] }],
  };
  return { api, run, cancel, confirm };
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
      "# Stores\n\n## Lidl Musterstadt\n- Chain: lidl\n- Market: DE90001 · Lidl, Weg 1, 12345 Musterstadt\n- Region: 5\n";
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
      const note = (extra: Partial<CatalogHeader>) =>
        formatCatalog(
          {
            header: {
              chain: "lidl",
              market: "DE90001",
              region: "5",
              sources: [],
              misses: [],
              parser: "lidl@1",
              ...extra,
            },
            offers: [],
            regular: [],
          },
          "Store",
          "en",
        );
      const AGAIN = "Read the flyer again (about 70 MB)";
      const mountWith = (a: Fake, extra: Partial<CatalogHeader>) => {
        const ids = parseStoresNote(LIDL).stores.map((x) => x.id);
        mount(a, LIDL, Object.fromEntries(ids.map((id) => [id, note(extra)])));
      };
      it("is not offered before a flyer was read", () => {
        mount(api(), LIDL);
        expect(button(AGAIN)).toBeUndefined();
      });
      it("is offered once a flyer was read or tried, asks the same question with the size, and runs with `large` and `force`", () => {
        const a = api();
        mountWith(a, { tried: "aktionsprospekt-30-11-2026-reg005@lidl@1" });
        click(button(AGAIN));
        expect(a.run).not.toHaveBeenCalled();
        expect(g.root.textContent).toContain("about 70 MB");
        click(button("Yes, download the flyer (70 MB)"));
        expect(a.run).toHaveBeenCalledWith({ large: true, force: true });
      });
      it("the first button still runs without `force`, also when a flyer was read", () => {
        const a = api();
        mountWith(a, { flyer: "aktionsprospekt-30-11-2026-reg005" });
        click(button("Fetch the Lidl flyer (about 70 MB)"));
        click(button("Yes, download the flyer (70 MB)"));
        expect(a.run).toHaveBeenCalledWith({ large: true });
      });
      it("is in German too", () => {
        setLanguage("de");
        mountWith(api(), { tried: "aktionsprospekt-30-11-2026-reg005@lidl@1" });
        expect(button("Prospekt neu laden (ca. 70 MB)")).toBeTruthy();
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
