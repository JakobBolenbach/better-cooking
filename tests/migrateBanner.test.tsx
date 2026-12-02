// @vitest-environment jsdom
// The banner and the dialog of the switch to prices per chain (#327, ADR 0012 D15): shown while something waits, lists what changes before the tap,
// runs only on "Switch now", says what was left, and shows nothing once everything is switched.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { setLanguage } from "../src/i18n";
import { chainOf } from "../src/chains";
import type { MigrationPlan } from "../src/migratePlan";
import type { MigrateApi, MigrationResult } from "../src/migrateService";
import { MigrateBanner } from "../src/ui/migrateBanner";
import { useGuide } from "./setupHarness";

const g = useGuide();
afterEach(() => setLanguage("en"));

const penny = chainOf("penny")!;
const PLAN: MigrationPlan = {
  stores: {
    text: "",
    added: [
      { chain: "Penny", chainId: "penny", name: "Penny Köln", address: "", id: "100001", use: "yes" },
      { chain: "Aldi Nord", chainId: "aldi-nord", name: "Aldi Nord", address: "", use: "auto" },
    ],
    kept: [],
    sections: [{ name: "Penny Köln", gone: true }],
    unconverted: [],
    regions: [],
    aliased: [],
  },
  notes: {
    merges: [
      {
        chain: penny,
        target: "Preise/Penny.md",
        sources: [
          {
            path: "Preise/Penny Köln.md",
            state: "ok",
            catalog: { header: { chain: "penny", sources: [], misses: [] }, offers: [], regular: [] },
          },
          {
            path: "Preise/Penny Süd.md",
            state: "damaged",
            problem: "counts",
            rescued: 2,
            catalog: { header: { chain: "penny", sources: [], misses: [] }, offers: [], regular: [] },
          },
        ],
        inPlace: false,
        trash: ["Preise/Penny Köln.md", "Preise/Penny Süd.md"],
        catalog: { header: { chain: "penny", sources: [], misses: [] }, offers: [], regular: [] },
        dropped: 0,
        retry: [],
        basis: { target: "", old: {} },
        regions: [],
      },
    ],
    blocked: [],
    unassigned: [],
  },
  conflicts: [
    {
      item: "Milch",
      product: "Vollmilch",
      chain: "Penny",
      says: [
        { store: "Penny Köln", choice: "yes" },
        { store: "Penny Süd", choice: "no" },
      ],
    },
  ],
  readAsChain: { prices: 3, choices: 2 },
  basis: "abc",
  retry: [],
  empty: false,
};
const EMPTY: MigrationPlan = {
  ...PLAN,
  stores: { ...PLAN.stores, added: [], sections: [] },
  notes: { merges: [], blocked: [], unassigned: [] },
  empty: true,
};
const DONE: MigrationResult = {
  stops: 2,
  merged: ["Penny"],
  trashed: ["a", "b"],
  left: [],
  failed: [],
  storesFailed: false,
  storesWaiting: false,
  waitingChains: [],
  changed: false,
};

function mount(plans: MigrationPlan[], result: MigrationResult = DONE, stores = "# Stores\n") {
  const queue = [...plans];
  const run = vi.fn(async () => result);
  const plan = vi.fn(async () => (queue.length > 1 ? queue.shift()! : queue[0]));
  const api: MigrateApi = { plan, run };
  const view = (text: string) => h(MigrateBanner, { api, stores: text });
  void act(() => render(view(stores), g.root));
  return { run, plan, api, again: (text: string) => void act(() => render(view(text), g.root)) };
}
const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const button = (label: string) =>
  [...g.root.querySelectorAll("button")].find((b) => b.textContent === label) as HTMLElement | undefined;

describe("the switch to prices per chain", () => {
  it("shows nothing while nothing waits", async () => {
    mount([EMPTY]);
    await flush();
    expect(g.root.textContent).toBe("");
  });
  it("shows the banner and the button while a section or a note of the beta waits; the plan is only read, nothing is run", async () => {
    const m = mount([PLAN]);
    await flush();
    expect(g.root.textContent).toContain("Prices now come per chain, not per store.");
    expect(button("Switch to prices per chain")).toBeTruthy();
    expect(m.run).not.toHaveBeenCalled();
  });
  it("lists what changes before the tap that does it, from the plan", async () => {
    const m = mount([PLAN]);
    await flush();
    await act(() => button("Switch to prices per chain")!.click());
    const text = g.root.textContent ?? "";
    expect(text).toContain("Penny Köln (Penny, 100001, use: yes)");
    expect(text).toContain("Aldi Nord (Aldi Nord, no market number, use: auto)");
    expect(text).toContain("“Penny Köln” goes");
    expect(text).toContain("Preise/Penny Köln.md, Preise/Penny Süd.md become Preise/Penny.md.");
    expect(text).toContain("To the trash once Preise/Penny.md is written: Preise/Penny Köln.md, Preise/Penny Süd.md");
    expect(text).toContain("Preise/Penny Süd.md is damaged (row count does not match): 2 prices are rescued");
    expect(text).toContain("Milch · Vollmilch at Penny: Penny Köln: yes, Penny Süd: no. The later row wins.");
    expect(text).toContain("3 prices in the price book and 2 product choices name a store of a chain.");
    expect(m.run).not.toHaveBeenCalled();
    await act(() => button("Cancel")!.click());
    expect(g.root.textContent).toContain("Prices now come per chain");
  });
  it("runs on 'Switch now', then shows what was done once the plan is empty", async () => {
    const m = mount([PLAN, EMPTY]);
    await flush();
    await act(() => button("Switch to prices per chain")!.click());
    await act(() => button("Switch now")!.click());
    await flush();
    expect(m.run).toHaveBeenCalledTimes(1);
    m.again("# Stores\n\nchanged");
    await flush();
    expect(g.root.textContent).toContain("Switched: 2 stores, 1 prices notes written, 2 old notes in the trash.");
    expect(g.root.textContent).not.toContain("Prices now come per chain");
  });
  it("says what stayed behind and what failed", async () => {
    mount([PLAN], { ...DONE, left: ["Preise/Penny Süd.md"], failed: ["Kaufland"], storesFailed: true });
    await flush();
    await act(() => button("Switch to prices per chain")!.click());
    await act(() => button("Switch now")!.click());
    await flush();
    const text = g.root.textContent ?? "";
    expect(text).toContain("Still in the folder (they block nothing): Preise/Penny Süd.md");
    expect(text).toContain("Not switched, the old notes are unchanged: Kaufland");
    expect(text).toContain("The Stores note could not be changed.");
  });
  it("is in German too", async () => {
    setLanguage("de");
    mount([PLAN]);
    await flush();
    expect(g.root.textContent).toContain("Die Preise kommen jetzt je Kette");
    expect(button("Auf Preise je Kette umstellen")).toBeTruthy();
    await act(() => button("Auf Preise je Kette umstellen")!.click());
    expect(g.root.textContent).toContain("Penny Köln (Penny, 100001, Nutzen: ja)");
    expect(button("Jetzt umstellen")).toBeTruthy();
  });
  it("hostile text from notes stays text: a name with markup is shown as it is, never as elements", async () => {
    const hostile: MigrationPlan = {
      ...PLAN,
      stores: {
        ...PLAN.stores,
        added: [
          {
            chain: "Penny",
            chainId: "penny",
            name: "<img src=x onerror=alert(1)>[[x]]",
            address: "",
            id: "100001",
            use: "yes",
          },
        ],
      },
    };
    mount([hostile]);
    await flush();
    await act(() => button("Switch to prices per chain")!.click());
    expect(g.root.querySelector("img")).toBeNull();
    expect(g.root.textContent).toContain("<img src=x onerror=alert(1)>[[x]]");
  });
  it("reads the plan again after a run that reports `changed`, so the dialog shows the notes as they are now", async () => {
    const m = mount([PLAN, PLAN], { ...DONE, changed: true });
    await flush();
    expect(m.plan).toHaveBeenCalledTimes(1);
    await act(() => button("Switch to prices per chain")!.click());
    await act(() => button("Switch now")!.click());
    await flush();
    expect(m.run).toHaveBeenCalledTimes(1);
    expect(m.plan).toHaveBeenCalledTimes(2);
  });
  it("reads the plan again when a chain note changes without changing its length", async () => {
    const queue = [PLAN, PLAN];
    const plan = vi.fn(async () => queue[0]);
    const api: MigrateApi = { plan, run: vi.fn(async () => DONE) };
    const view = (t: string) => h(MigrateBanner, { api, stores: "# Stores\n", catalogs: { penny: t } });
    void act(() => render(view("fetched: 2026-12-01"), g.root));
    await flush();
    void act(() => render(view("fetched: 2026-12-02"), g.root));
    await flush();
    expect(plan).toHaveBeenCalledTimes(2);
  });
  it("the retry button passes the basis of the plan it shows, so a run that finds other texts changes nothing", async () => {
    const RETRY: MigrationPlan = { ...EMPTY, retry: ["Preise/Penny Süd.md"], basis: "abc" };
    const m = mount([RETRY]);
    await flush();
    await act(() => button("Try again")!.click());
    expect(m.run).toHaveBeenCalledWith("abc");
  });
});
