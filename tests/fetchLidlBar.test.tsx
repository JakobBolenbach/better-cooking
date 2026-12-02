// @vitest-environment jsdom
// The real way a user goes (#238, ADR 0012 "fetched prices"): the buttons of the "Fetch prices" bar over the real fetcher, with fake transports. A flyer that
// was read and not accepted is not loaded again by the first button, says why and how to read it anew, and "Read the flyer again" loads it anew.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";

vi.mock("obsidian", async () => (await import("./fetchLidlObsidian")).obsidianFake());

import { setLanguage } from "../src/i18n";
import { FetchPricesBar } from "../src/ui/fetchPricesBar";
import { header } from "./chains/lidlFixtures";
import { setup, STORES } from "./fetchLidlHarness";
import { useGuide } from "./setupHarness";
import { parseStoresNote } from "../src/storesNote";

const g = useGuide();
const real = window.setTimeout.bind(window);
beforeEach(() => {
  // today is pinned (the bar compares the week of a flyer with it); only the date is faked
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 2, 9, 30));
  // the pause per host fires at once; the long timeouts never do
  vi.spyOn(window, "setTimeout").mockImplementation(((fn: () => void, ms?: number) =>
    (ms ?? 0) >= 10_000 ? 0 : real(fn, 0)) as never);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  setLanguage("en");
});

const button = (label: string) => [...g.root.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);
const click = (el: Element | null | undefined): void =>
  void act(() => {
    (el as HTMLElement).click();
  });
const LIDL =
  "# Stores\n\n## Lidl Musterstadt\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n- Region: 901\n";

describe("the bar over the real fetcher", () => {
  it("a tap reads the flyer; after a flyer that was discarded the first button skips it and says so, and 'Read the flyer again' loads it anew", async () => {
    expect(STORES).toContain("Lidl Musterstadt");
    const r = setup({ stores: LIDL, pages: () => [[header()]] });
    const id = parseStoresNote(LIDL).stores[0].id;
    const draw = (): void =>
      void act(() => {
        const catalogs = { [id]: r.texts.get("Prices/Lidl Musterstadt.md") ?? "" };
        render(h(FetchPricesBar, { api: r.fetcher, stores: LIDL, catalogs }), g.root);
      });
    const finished = async (before: unknown) => {
      await vi.waitFor(() => expect(r.fetcher.state().entries).not.toBe(before));
      await vi.waitFor(() => expect(r.fetcher.state().running).toBe(false));
      await act(async () => undefined);
      draw();
    };
    const tapYes = async (first: string) => {
      const before = r.fetcher.state().entries;
      click(button(first));
      await sized();
      click(button("Yes, download the flyer (70 MB)"));
      await finished(before);
    };
    const sized = () =>
      vi.waitFor(async () => {
        await act(async () => undefined);
        expect(button("Yes, download the flyer (70 MB)")).toBeTruthy();
      });
    const buttons = () => [...g.root.querySelectorAll("button")].map((b) => b.textContent?.trim());
    draw();
    expect(button("Read the flyer again")).toBeUndefined();

    // the first tap names the real size (read from the small documents) and downloads nothing; the yes downloads
    click(button("Fetch the Lidl flyer"));
    await sized();
    expect(r.downloads).toHaveLength(0);
    expect(g.root.textContent).toContain("a PDF of 70 MB");
    click(button("Not now"));
    await tapYes("Fetch the Lidl flyer");
    expect(r.downloads).toHaveLength(1);
    expect(g.root.textContent).toContain("the flyer was read, but not enough offers");

    // on the day it was read there is no button at all (a file that arrived is not loaded twice in a day), and no wrong hint
    expect(buttons()).toEqual([]);
    expect(g.root.textContent).toContain("A new try is possible tomorrow");
    expect(g.root.textContent).not.toContain("read already");
    // on a later day of the same week there is exactly one button, 'read again', and it loads the flyer anew
    r.setNow(new Date(2026, 11, 3, 9, 30));
    vi.setSystemTime(new Date(2026, 11, 3, 9, 30));
    draw();
    expect(buttons()).toEqual(["Read the flyer again"]);
    await tapYes("Read the flyer again");
    expect(r.downloads).toHaveLength(2);
  });
});
