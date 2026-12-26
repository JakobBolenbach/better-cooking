// @vitest-environment jsdom
// The box of "Fetch prices" for a paused chain and after a run (#704): a pause is never a reason for the red box, the chain never leaves the box,
// its line says what happened and how to try by
// hand, an empty summary is not drawn and ended offers are named once.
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
      expect(g.root.textContent).toContain("You can try again by hand with “Fetch again” (menu ⋯).");
    }
  });

  it("stays in the box without the automatic fetch, without a day for it", () => {
    mount(false, expired("blocked"));
    expect(g.root.textContent).toContain("Aldi Nord: the site refused the request.");
    expect(g.root.textContent).not.toContain("Not fetched automatically");
  });

  it("says after a changed page only that the page looked different, what stays and the day", () => {
    setLanguage("de");
    mount(true, note({ attempt: { day: today, result: "changed" } }));
    expect(g.root.textContent).toContain("Aldi Nord: Die Seite sah anders aus als erwartet.");
    expect(g.root.textContent).not.toContain("Update");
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
    expect(g.root.textContent).not.toContain("The offers are of a past week");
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
