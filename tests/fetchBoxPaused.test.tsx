// @vitest-environment jsdom
// The box of "Fetch prices" for a paused chain and after a run (#704): a pause is never a reason for the red box, the chain never leaves the box,
// its line says what happened and how to try by
// hand, that nothing is to do and which prices the plan uses (#717), an empty summary is not drawn and ended offers are named once.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { addDays } from "../src/dates";
import { largeLeftOut } from "../src/fetchAuto";
import { barModel, needsFetch, shortDay } from "../src/fetchBar";
import type { PricesApi } from "../src/fetchProgress";
import type { RunEntry } from "../src/fetchStatus";
import { setLanguage, tr } from "../src/i18n";
import { holdOver } from "../src/largeBudget";
import { todayIso } from "../src/parse";
import type { CatalogHeader, OfferRow, RegularRow } from "../src/priceCatalog";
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

const offerRow = (): OfferRow => ({
  product: "Butter",
  brand: "",
  price: 1.49,
  amount: "250 g",
  unitPrice: "",
  from: addDays(today, -1),
  until: addDays(today, 3),
  id: "o-1",
});
const BUTTER: RegularRow = {
  product: "Butter",
  brand: "",
  price: 1.99,
  amount: "250 g",
  seen: today,
  id: "r-1",
  kind: "regular",
  unitPrice: "",
  page: "",
};
/** Paused today after a changed page, fetched today: the offers of the note are fresh. */
const running = (rows: { offers?: OfferRow[]; regular?: RegularRow[] }): string =>
  formatCatalog(
    {
      header: {
        chain: "aldi-nord",
        format: "chain",
        sources: [],
        misses: [],
        fetched: `${today}T09:00`,
        week: { from: addDays(today, -1), until: addDays(today, 3) },
        attempt: { day: today, result: "changed" },
      },
      offers: rows.offers ?? [offerRow()],
      regular: rows.regular ?? [],
    },
    "Aldi Nord",
    "en",
  );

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
const mount = (auto: boolean, text: string, entries: RunEntry[] | null = null, extra: Partial<PricesApi> = {}): void =>
  void act(() =>
    render(
      h(FetchPricesBar, {
        api: { ...api(auto, entries), ...extra },
        stores: STORES,
        catalogs: { "aldi-nord": text },
        hint: true,
      }),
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
      expect(g.root.textContent).toContain("If you do not want to wait: tap “Fetch prices”.");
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
    expect(text).toContain("Aldi Nord: Die Seite sah anders aus als erwartet.");
    expect(text).toContain("Du musst nichts tun.");
    expect(text).toContain("Von dort hat der Plan gerade keine geholten Preise.");
    expect(text).toMatch(
      /Automatisch wird frühestens am \d\d\.\d\d\. wieder geholt, wenn du den Einkaufsplan öffnest\./,
    );
    expect(text).not.toContain("Die bisherigen Preise bleiben");
  });

  it("without the automatic fetch promises no try and no “nothing to do”; with fresh offers it names “Fetch again” (#717)", () => {
    mount(false, running({}));
    const text = g.root.textContent ?? "";
    expect(text).toContain("The automatic fetch is off. If you want fresh prices, tap “Fetch again” (menu ⋯).");
    expect(text).not.toContain("You do not need to do anything.");
    expect(text).not.toContain(tr("fetchPausedUntil", { day: shortDay(addDays(today, 7), "en") }));
  });

  it("without the automatic fetch and with ended offers names the plain button (#717)", () => {
    mount(false, expired("blocked"));
    expect(g.root.textContent).toContain("If you want fresh prices, tap “Fetch prices”.");
    expect(g.root.textContent).not.toContain("You do not need to do anything.");
  });

  it("says “nothing to do” with the automatic fetch on (#717)", () => {
    mount(true, running({}));
    expect(g.root.textContent).toContain("You do not need to do anything.");
    expect(g.root.textContent).toContain("If you do not want to wait: tap “Fetch again” (menu ⋯).");
  });

  it("says once what holds for all paused chains: nothing to do, and how to try", () => {
    const stores = STORES + "| Aldi Süd | Aldi | | | | yes |\n";
    const catalogs = {
      "aldi-nord": running({}),
      "aldi-sued": running({}).replace("chain: aldi-nord", "chain: aldi-sued"),
    };
    const draw = (auto: boolean) =>
      void act(() => render(h(FetchPricesBar, { api: api(auto), stores, catalogs, hint: true }), g.root));
    const times = (part: string) => (g.root.textContent ?? "").split(part).length - 1;
    for (const auto of [true, false]) {
      draw(auto);
      expect(times("the page looked different")).toBe(2);
      expect(times("You do not need to do anything.")).toBe(auto ? 1 : 0);
      expect(times("“Fetch again” (menu ⋯)")).toBe(1);
    }
  });

  it("does not say that nothing is to do when no price comes without a tap", () => {
    mount(false, running({ offers: [] }));
    expect(g.root.textContent).toContain("For now the plan has no fetched prices from there.");
    expect(g.root.textContent).not.toContain("You do not need to do anything.");
  });

  it("promises no automatic try for Lidl on a phone, where only a tap fetches it", () => {
    const stores =
      "# Stores\n\n## Lidl A\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n- Region: 901\n";
    const text = formatCatalog(
      {
        header: {
          chain: "lidl",
          format: "chain",
          market: "DE90001",
          region: "901",
          sources: [],
          misses: [],
          attempt: { day: today, result: "changed" },
        },
        offers: [],
        regular: [],
      },
      "Lidl",
      "en",
    );
    const autoLeavesOut = (day: string) =>
      largeLeftOut({ mobile: true, largeConfirmed: true, hold: holdOver(undefined) }, day);
    void act(() =>
      render(
        h(FetchPricesBar, { api: { ...api(true), autoLeavesOut }, stores, catalogs: { lidl: text }, hint: true }),
        g.root,
      ),
    );
    const shown = g.root.textContent ?? "";
    expect(shown).toContain("Lidl: the page looked different than expected.");
    expect(shown).toContain("This device does not fetch it automatically.");
    expect(shown).not.toContain("next automatic try");
    expect(shown).not.toContain("You do not need to do anything.");
    expect(shown).toContain("If you want fresh prices, tap “Fetch prices”.");
  });

  it.each([
    ["read and not taken", { tried: "rejected@lidl@1", flyer: "older" }, false],
    ["read, its week still runs", { tried: "now@lidl@1", flyer: "now", week: { from: today, until: today } }, false],
    ["read, its week is over", { tried: "older@lidl@1", flyer: "older", week: old }, true],
    ["read by an older parser", { tried: "rejected@lidl@0" }, true],
  ])("offers a button for a paused Lidl only where a tap reads something: %s (#717)", (_, header, helps) => {
    const stores =
      "# Stores\n\n## Lidl A\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n- Region: 901\n";
    const text = formatCatalog(
      {
        header: {
          chain: "lidl",
          format: "chain",
          market: "DE90001",
          region: "901",
          sources: [],
          misses: [],
          fetched: `${old.from}T09:00`,
          attempt: { day: today, result: "changed" },
          ...header,
        },
        offers: [],
        regular: [],
      },
      "Lidl",
      "en",
    );
    void act(() => render(h(FetchPricesBar, { api: api(true), stores, catalogs: { lidl: text }, hint: true }), g.root));
    const shown = g.root.textContent ?? "";
    expect(shown).toContain("Lidl: the page looked different than expected.");
    expect(shown).toContain("You do not need to do anything.");
    expect(shown.includes("If you do not want to wait")).toBe(helps);
  });

  it("names the chains a button helps when it does not help all of them (#717)", () => {
    const stores =
      STORES +
      "\n## Lidl A\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n- Region: 901\n";
    const lidl = formatCatalog(
      {
        header: {
          chain: "lidl",
          format: "chain",
          market: "DE90001",
          region: "901",
          sources: [],
          misses: [],
          tried: "rejected@lidl@1",
          attempt: { day: today, result: "changed" },
        },
        offers: [],
        regular: [],
      },
      "Lidl",
      "en",
    );
    void act(() =>
      render(
        h(FetchPricesBar, { api: api(true), stores, catalogs: { "aldi-nord": running({}), lidl }, hint: true }),
        g.root,
      ),
    );
    expect(g.root.textContent).toContain("Aldi Nord: If you do not want to wait: tap “Fetch again” (menu ⋯).");
  });

  it("says that the plan goes on with the offers that still hold", () => {
    mount(true, running({}));
    expect(g.root.textContent).toContain("The plan goes on with the offers that are still valid there.");
  });

  it("says that the plan uses only regular prices when no offer holds", () => {
    mount(true, running({ offers: [], regular: [BUTTER] }));
    expect(g.root.textContent).toContain("For now the plan uses only regular prices there.");
  });

  it("does not count an app offer while app prices are off", () => {
    const text = running({ offers: [{ ...offerRow(), price: undefined, appPrice: 0.99 }], regular: [BUTTER] });
    mount(true, text, null, { appPrices: () => false });
    expect(g.root.textContent).toContain("For now the plan uses only regular prices there.");
  });

  it("is gone once the parser of the chain is newer than the one in the note", () => {
    const text = formatCatalog(
      {
        header: {
          chain: "aldi-sued",
          format: "chain",
          sources: [],
          misses: [],
          parser: "aldi-sued@1",
          attempt: { day: today, result: "changed" },
        },
        offers: [],
        regular: [],
      },
      "Aldi Süd",
      "en",
    );
    const stores = STORES.replace("Aldi Nord | Aldi |", "Aldi Süd | Aldi |");
    expect(barModel(stores, { "aldi-sued": text }, today)).toMatchObject({ paused: [], missing: ["Aldi Süd"] });
    void act(() =>
      render(h(FetchPricesBar, { api: api(true), stores, catalogs: { "aldi-sued": text }, hint: true }), g.root),
    );
    expect(g.root.textContent).not.toContain("the page looked different");
    expect(g.root.textContent).toContain("Aldi Süd");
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
    expect(g.root.textContent).toContain("For Aldi Nord the plan works with regular prices");
  });
});

describe("a week that is over before its Sunday (#717)", () => {
  const week = { from: "2026-12-21", until: "2026-12-26" };
  const ended = formatCatalog(
    {
      header: { chain: "aldi-nord", format: "chain", sources: [], misses: [], fetched: "2026-12-21T09:00", week },
      offers: [{ ...offerRow(), ...week }],
      regular: [],
    },
    "Aldi Nord",
    "en",
  );
  it("is named quietly on the Sunday: the plan has no offer, and new ones come on Monday", () => {
    const m = barModel(STORES, { "aldi-nord": ended }, "2026-12-27");
    expect(m.ended).toEqual([{ name: "Aldi Nord", until: "2026-12-26", next: "2026-12-28" }]);
    expect(needsFetch(m)).toBe(false);
  });
  it("is over on Monday: the offers are of last week and the box asks for a fetch", () => {
    const m = barModel(STORES, { "aldi-nord": ended }, "2026-12-28");
    expect(m).toMatchObject({ ended: [], lastWeek: ["Aldi Nord"] });
    expect(needsFetch(m)).toBe(true);
  });
  it("is not said while the offers hold", () => {
    expect(barModel(STORES, { "aldi-nord": ended }, "2026-12-26").ended).toEqual([]);
  });
  it("is drawn with the weekdays, without a red box", () => {
    vi.useFakeTimers({ now: new Date("2026-12-27T10:00:00"), toFake: ["Date"] });
    try {
      mount(true, ended);
      expect(g.root.textContent).toContain("Aldi Nord: the offers ran until Saturday, new ones come from Monday.");
      expect(g.root.querySelector(".rz-holen-alt")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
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

describe("the notice the user confirms (#717)", () => {
  it.each([
    ["de", /7 Tage.*Update/],
    ["en", /7 days.*update/],
  ] as const)("says that the pause after a changed page can end with an update (%s)", (lang, says) => {
    setLanguage(lang);
    expect(tr("fetchAutoWhat")).toMatch(says);
  });
});
