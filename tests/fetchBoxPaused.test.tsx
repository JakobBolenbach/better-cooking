// @vitest-environment jsdom
// The box of "Fetch prices" for a paused chain and after a run (#704): a pause is never a reason for the red box, the chain never leaves the box,
// its line says what happened and how to try by
// hand, that nothing is to do and which prices the plan uses (#717), an empty summary is not drawn and ended offers are named once.
import { afterEach, describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { addDays } from "../src/dates";
import { barModel, needsFetch } from "../src/fetchBar";
import type { PricesApi } from "../src/fetchProgress";
import type { RunEntry } from "../src/fetchStatus";
import { setLanguage } from "../src/i18n";
import { todayIso } from "../src/parse";
import type { CatalogHeader } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { FetchPricesBar } from "../src/ui/fetchPricesBar";
import { useGuide } from "./setupHarness";

const g = useGuide();
afterEach(() => setLanguage("en"));

const STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n";
const note = (header: Partial<CatalogHeader>): string =>
  formatCatalog(
    { header: { chain: "aldi-nord", format: "chain", sources: [], misses: [], ...header }, offers: [], regular: [] },
    "Aldi Nord",
    "en",
  );
const today = todayIso();
const old = { from: addDays(today, -12), until: addDays(today, -7) };
/** Paused today, the offers of the note have ended. */
const expired = (result: "blocked" | "changed"): string =>
  note({ fetched: `${old.from}T09:00`, week: old, attempt: { day: today, result } });

const api = (auto: boolean, entries: RunEntry[] | null = null): PricesApi => ({
  mobile: false,
  state: () => ({ running: false, stores: [], entries }),
  subscribe: () => () => undefined,
  run: async () => undefined,
  cancel: () => undefined,
  confirmed: () => true,
  confirm: () => undefined,
  confirmReference: () => undefined,
  referenceDeclined: () => false,
  referenceAsk: () => false,
  autoOn: () => auto,
  autoStored: () => auto,
  setAuto: () => undefined,
  auto: async () => undefined,
  chainsInUse: () => [],
});
const mount = (auto: boolean, text: string, entries: RunEntry[] | null = null): void =>
  void act(() =>
    render(
      h(FetchPricesBar, { api: api(auto, entries), stores: STORES, catalogs: { "aldi-nord": text }, hint: true }),
      g.root,
    ),
  );
const failed = (status: "blocked" | "offline", extra: Partial<RunEntry> = {}): RunEntry => ({
  name: "Aldi Nord",
  outcome: { status, products: [], urls: [] },
  offers: 0,
  regular: 0,
  ...extra,
});

describe("a paused chain", () => {
  it.each(["blocked", "changed"] as const)("is no reason for the red box, with ended offers or none (%s)", (result) => {
    for (const text of [expired(result), note({ attempt: { day: today, result } })]) {
      const m = barModel(STORES, { "aldi-nord": text }, today);
      expect(m.paused.map((p) => p.name)).toEqual(["Aldi Nord"]);
      expect(needsFetch(m)).toBe(false);
      mount(true, text);
      expect(g.root.querySelector(".rz-holen-alt")).toBeNull();
      expect(g.root.querySelector(".rz-knopf-haupt")).toBeNull();
      expect(g.root.textContent).toContain("If you do not want to wait: “Fetch again” (menu ⋯).");
    }
  });

  it("stays in the box without the automatic fetch, without a day for it", () => {
    mount(false, expired("blocked"));
    expect(g.root.textContent).toContain("Aldi Nord: the site refused the request.");
    expect(g.root.textContent).not.toContain("next automatic try");
  });

  it("says in German what happened, that nothing is to do, which prices count and when it is asked again (#717)", () => {
    setLanguage("de");
    mount(true, expired("changed"));
    const text = g.root.textContent ?? "";
    expect(text).toContain("Aldi Nord: Die Seite sah anders aus als erwartet. Du musst nichts tun.");
    expect(text).toContain("Von dort hat der Plan gerade keine geholten Preise.");
    expect(text).toMatch(
      /Automatisch wird frühestens am \d\d\.\d\d\. wieder geholt, wenn du den Einkaufsplan öffnest\./,
    );
    expect(text).not.toContain("Die bisherigen Preise bleiben");
  });

  it("without the automatic fetch the next try is the user's tap", () => {
    mount(false, expired("changed"));
    expect(g.root.textContent).toContain("the next try comes when you tap “Fetch prices” again.");
  });
});

describe("the summary in the box", () => {
  it("is not drawn when the box says everything already", () => {
    mount(true, expired("blocked"), [failed("blocked", { expired: true })]);
    expect(g.root.querySelector(".rz-holen-ergebnis")).toBeNull();
  });

  it("does not call the offers of a chain ended a second time", () => {
    const text = note({ fetched: `${old.from}T09:00`, week: old, attempt: { day: today, result: "offline" } });
    mount(true, text, [failed("offline", { why: "offline", expired: true })]);
    expect(g.root.textContent).not.toContain("The offers have ended");
    expect(g.root.textContent).toContain("For Aldi Nord the plan works with the usual prices");
  });
});

describe("offers that start a week from now", () => {
  it("are named with the date, nearer ones with the weekday", () => {
    for (const [ahead, shown] of [
      [7, /offers only from \d/],
      [2, /offers only from [A-Z][a-z]+day/],
    ] as const) {
      const from = addDays(today, ahead);
      mount(false, note({ fetched: `${today}T09:00`, week: { from, until: addDays(from, 5) } }));
      expect(g.root.textContent).toMatch(shown);
    }
  });
});

describe("a damaged prices note", () => {
  const damaged = "---\nbetter-cooking: fetched-prices\nchain: aldi-nord\nformat: nonsense\n---\n# Aldi Nord\n";
  it("is named in the box wherever it makes the box red, also where the page shows a store search", () => {
    expect(barModel(STORES, { "aldi-nord": damaged }, today).damaged).toEqual(["Aldi Nord"]);
    void act(() =>
      render(
        h(FetchPricesBar, { api: api(false), stores: STORES, catalogs: { "aldi-nord": damaged }, hint: false }),
        g.root,
      ),
    );
    expect(g.root.textContent).toContain("The prices for Aldi Nord are damaged");
  });
});
