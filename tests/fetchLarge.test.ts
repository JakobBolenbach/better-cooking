import { describe, expect, it } from "vitest";
import { barModel } from "../src/fetchBar";
import { isLarge, storesForRun } from "../src/fetchLarge";
import type { CatalogHeader } from "../src/priceCatalogHeader";
import { formatCatalog } from "../src/priceCatalogWrite";
import { parseStoresNote } from "../src/storesNote";

const STORES =
  "# Stores\n\n## Aldi\n- Chain: aldi-nord\n\n## Lidl Musterstadt\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n- Region: 901\n\n## Lidl ohne Markt\n- Chain: lidl\n\n## Hand\n- Place: Köln\n";
const stores = () => parseStoresNote(STORES).stores;

describe("which stores a run touches", () => {
  it("knows the chains with one big download", () => {
    expect(stores().map((s) => [s.name, isLarge(s)])).toEqual([
      ["Aldi", false],
      ["Lidl Musterstadt", true],
      ["Lidl ohne Markt", true],
      ["Hand", false],
    ]);
  });
  it("a run without `large` (the button, an automatic fetch) never touches them, one with it touches only them", () => {
    expect(storesForRun(stores(), undefined).map((s) => s.name)).toEqual(["Aldi", "Hand"]);
    expect(storesForRun(stores(), false).map((s) => s.name)).toEqual(["Aldi", "Hand"]);
    expect(storesForRun(stores(), true).map((s) => s.name)).toEqual(["Lidl Musterstadt", "Lidl ohne Markt"]);
  });
});

describe("the bar's model", () => {
  it("keeps the Lidl store out of the normal buttons and names its size, hosts and whether a flyer is due", () => {
    const m = barModel(STORES, {}, "2026-12-02");
    expect(m.fetchable).toBe(1);
    expect(m.withChain).toBe(3);
    expect(m.missing).toEqual(["Aldi"]);
    expect(m.large).toEqual({
      names: ["Lidl Musterstadt"],
      mb: 70,
      hosts: ["www.lidl.de", "endpoints.leaflets.schwarz", "assets.leaflets.schwarz"],
      due: true,
      again: false,
    });
  });
  describe("'read again'", () => {
    const note = (extra: Partial<CatalogHeader>) =>
      formatCatalog(
        {
          header: { chain: "lidl", market: "DE90001", sources: [], misses: [], parser: "lidl@1", ...extra },
          offers: [],
          regular: [],
        },
        "Store",
        "en",
      );
    const model = (extra: Partial<CatalogHeader>, today = "2026-12-02") =>
      barModel(STORES, Object.fromEntries(stores().map((s) => [s.id, note(extra)])), today).large;
    const CURRENT = "aktionsprospekt-30-11-2026-05-12-2026-reg901";
    const LAST = "aktionsprospekt-23-11-2026-28-11-2026-reg901";
    const yesterday = { day: "2026-12-01", result: "ok" as const };
    const today = { day: "2026-12-02", result: "ok" as const };
    const week = { from: "2026-11-30", until: "2026-12-05" };

    it("is not offered before a flyer was read", () => {
      expect(model({})?.again).toBe(false);
    });
    it("is offered for a flyer of this week that was read and not accepted on an earlier day", () => {
      expect(model({ tried: `${CURRENT}@lidl@1`, attempt: yesterday })?.again).toBe(true);
    });
    it("is offered for offers of this week that are in the note from an earlier day", () => {
      expect(model({ flyer: CURRENT, fetched: "2026-12-01T09:00", week, attempt: yesterday })).toMatchObject({
        again: true,
        due: false,
      });
    });
    it("is not offered on the day the flyer was read: a file that arrived is not loaded twice in a day", () => {
      expect(model({ tried: `${CURRENT}@lidl@1`, attempt: today })?.again).toBe(false);
      expect(model({ flyer: CURRENT, fetched: "2026-12-02T09:00", week, attempt: today })).toMatchObject({
        again: false,
        due: false,
      });
    });
    it("is not offered for the flyer of a past week: a new flyer is due, and only the first button gets it", () => {
      expect(model({ tried: `${LAST}@lidl@1`, attempt: yesterday })).toMatchObject({ again: false, due: true });
      expect(
        model({
          flyer: LAST,
          fetched: "2026-11-25T09:00",
          week: { from: "2026-11-23", until: "2026-11-28" },
          attempt: { day: "2026-11-25", result: "ok" },
        }),
      ).toMatchObject({ again: false, due: true });
    });
    it("is offered on a Sunday for the flyer that ended on the Saturday, and not from Monday on", () => {
      const sunday = "2026-12-06";
      expect(model({ tried: `${CURRENT}@lidl@1`, attempt: { day: "2026-12-04", result: "ok" } }, sunday)?.again).toBe(
        true,
      );
      expect(
        model({ tried: `${CURRENT}@lidl@1`, attempt: { day: "2026-12-04", result: "ok" } }, "2026-12-07")?.again,
      ).toBe(false);
    });
    it("is not offered when the week of the flyer that was read cannot be told (no wrong claim)", () => {
      expect(model({ tried: "aktionsprospekt-x@lidl@1", attempt: yesterday })?.again).toBe(false);
      expect(
        model({ tried: `${CURRENT}`.replace(/\d{2}-\d{2}-\d{4}/, "99-99-9999") + "@lidl@1", attempt: yesterday })
          ?.again,
      ).toBe(false);
    });
  });
  it("has no large part without a Lidl store with a market", () => {
    expect(barModel("# Stores\n\n## Aldi\n- Chain: aldi-nord\n", {}, "2026-12-02").large).toBeUndefined();
  });
});
