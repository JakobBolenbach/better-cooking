// @vitest-environment jsdom
// The real way a user goes (#238, ADR 0012 "fetched prices"): the buttons of the "Fetch prices" bar over the real fetcher, with fake transports. The flyer
// is read by the normal button without a question (#676); one that was read and not accepted is not loaded again by it, says why and how to read it anew, and "Fetch again" loads it anew.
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
  "# Stores\n\n## Lidl\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n- Region: 901\n";

describe("the bar over the real fetcher", () => {
  it("the normal button reads the flyer without a question; a flyer that was discarded is skipped by it and says so, and 'Fetch again' loads it anew", async () => {
    expect(STORES).toContain("Lidl");
    let told: unknown;
    const r = setup({
      stores: LIDL,
      pages: () => [[header()]],
      host: { lidlNote: { load: () => told, save: (v) => void (told = v) } },
    });
    const id = parseStoresNote(LIDL).stores[0].id;
    const draw = (): void =>
      void act(() => {
        const catalogs = { [id]: r.texts.get("Prices/Lidl.md") ?? "" };
        render(h(FetchPricesBar, { api: r.fetcher, stores: LIDL, catalogs }), g.root);
      });
    const tap = async (label: string) => {
      const before = r.fetcher.state().entries;
      click(button(label));
      await vi.waitFor(() => expect(r.fetcher.state().entries).not.toBe(before));
      await vi.waitFor(() => expect(r.fetcher.state().running).toBe(false));
      await act(async () => undefined);
      draw();
    };
    draw();
    // no button of its own and no line about one: the one button is the normal one
    expect(button("Fetch the Lidl flyer")).toBeUndefined();
    expect(g.root.textContent).not.toContain("never by itself");

    // the tap downloads at once (the device confirmed the notice; no question, no size to confirm) and says so once
    await tap("Fetch prices");
    expect(r.downloads).toHaveLength(1);
    expect(g.root.textContent).toContain("the flyer was read, but not enough offers");
    expect(g.root.textContent).toContain(
      "The Lidl flyer now comes with the normal price fetch, about 70 to 85 MB a week.",
    );

    // the same day a tap downloads nothing (the file arrived today); on a later day of the week the discarded flyer is skipped and the line says how to read it anew
    await tap("Fetch prices");
    expect(r.downloads).toHaveLength(1);
    r.setNow(new Date(2026, 11, 3, 9, 30));
    vi.setSystemTime(new Date(2026, 11, 3, 9, 30));
    draw();
    await tap("Fetch prices");
    expect(r.downloads).toHaveLength(1);
    expect(g.root.textContent).toContain("Fetch again");
    expect(g.root.textContent).not.toContain("The Lidl flyer now comes");
    await tap("Fetch again");
    expect(r.downloads).toHaveLength(2);
  });
});
