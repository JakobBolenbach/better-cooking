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
  });
  it("a run with `large` is bound to that store; the stores of the same flyer follow unless they are current, others never", () => {
    const [, musterstadt, ohneMarkt] = stores();
    expect(storesForRun(stores(), musterstadt.id).map((s) => s.name)).toEqual(["Lidl Musterstadt"]);
    expect(storesForRun(stores(), ohneMarkt.id).map((s) => s.name)).toEqual(["Lidl ohne Markt"]);
    expect(storesForRun(stores(), "aldi")).toEqual([]);
    expect(storesForRun(stores(), "gone")).toEqual([]);
    expect(storesForRun(stores(), musterstadt.id, () => "current")).toEqual([]);
    const twin = parseStoresNote(
      STORES.replace(
        "## Lidl ohne Markt\n- Chain: lidl",
        "## Lidl Zwilling\n- Chain: lidl\n- Market: DE90002 · Lidl, Nebenstr. 1, 12345 Musterstadt\n- Region: 901",
      ),
    ).stores;
    const t = twin.find((s) => s.name === "Lidl Zwilling")!;
    expect(storesForRun(twin, musterstadt.id).map((s) => s.name)).toEqual(["Lidl Musterstadt", "Lidl Zwilling"]);
    expect(storesForRun(twin, musterstadt.id, (s) => (s === t ? "current" : "due")).map((s) => s.name)).toEqual([
      "Lidl Musterstadt",
    ]);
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
      today: false,
      target: stores()[1].id,
    });
  });
  describe("'read again' and the main button", () => {
    const offer = {
      product: "Beispiel Obst a",
      brand: "",
      price: 1.99,
      amount: "1 kg",
      unitPrice: "",
      from: "2026-11-30",
      until: "2026-12-05",
      id: "o1",
    };
    const note = (extra: Partial<CatalogHeader>, withOffers = false) =>
      formatCatalog(
        {
          header: { chain: "lidl", market: "DE90001", sources: [], misses: [], parser: "lidl@1", ...extra },
          offers: withOffers ? [offer] : [],
          regular: [],
        },
        "Store",
        "en",
      );
    const model = (extra: Partial<CatalogHeader>, today = "2026-12-02", withOffers = false) =>
      barModel(STORES, Object.fromEntries(stores().map((s) => [s.id, note(extra, withOffers)])), today).large;
    const CURRENT = "aktionsprospekt-30-11-2026-05-12-2026-reg901";
    const LAST = "aktionsprospekt-23-11-2026-28-11-2026-reg901";
    const yesterday = { day: "2026-12-01", result: "ok" as const };
    const today = { day: "2026-12-02", result: "ok" as const };
    const week = { from: "2026-11-30", until: "2026-12-05" };
    const read = { flyer: CURRENT, tried: `${CURRENT}@lidl@1`, fetched: "2026-12-01T09:00", week };

    it("before a flyer was read only the main button is due", () => {
      expect(model({})).toMatchObject({ due: true, again: false, today: false });
    });
    it("a flyer of this week that was read and not accepted: only 'read again', never both buttons (the main one would ask for the size and download nothing)", () => {
      expect(model({ tried: `${CURRENT}@lidl@1`, attempt: yesterday })).toMatchObject({
        due: false,
        again: true,
        today: false,
      });
    });
    it("a flyer that was read and whose offers are in the note ends the matter for the week: no button at all", () => {
      expect(model({ ...read, attempt: yesterday }, "2026-12-02", true)).toMatchObject({
        due: false,
        again: false,
        today: false,
      });
      expect(model({ ...read, attempt: yesterday }, "2026-12-04", true)).toMatchObject({ due: false, again: false });
    });
    it("`today` only when a body really arrived today; after a transfer without a body the one repeat is offered as 'read again'", () => {
      const extra = { tried: `${CURRENT}@lidl@1`, attempt: today };
      const idle = (body: boolean) =>
        barModel(STORES, Object.fromEntries(stores().map((s) => [s.id, note(extra)])), "2026-12-02", body).large;
      expect(idle(true)).toMatchObject({ again: false, today: true });
      expect(idle(false)).toMatchObject({ again: true, today: false, target: stores()[1].id });
    });
    it("a flyer that was read and accepted but whose offers are gone from the note is offered anew by 'read again'", () => {
      expect(model({ ...read, attempt: yesterday })).toMatchObject({ due: false, again: true });
    });
    it("on the day it was read and not accepted there is no button, and the line says a new try is possible tomorrow", () => {
      expect(model({ tried: `${CURRENT}@lidl@1`, attempt: today })).toMatchObject({
        due: false,
        again: false,
        today: true,
      });
    });
    it("a flyer of a past week: the main button is due and there is no 'read again'", () => {
      expect(model({ tried: `${LAST}@lidl@1`, attempt: yesterday })).toMatchObject({ again: false, due: true });
      expect(
        model({
          flyer: LAST,
          tried: `${LAST}@lidl@1`,
          fetched: "2026-11-25T09:00",
          week: { from: "2026-11-23", until: "2026-11-28" },
          attempt: { day: "2026-11-25", result: "ok" },
        }),
      ).toMatchObject({ again: false, due: true });
    });
    it("a flyer that was read by an older parser is not 'read this week': the main button is due", () => {
      expect(model({ tried: `${CURRENT}@lidl@0`, attempt: yesterday })).toMatchObject({ again: false, due: true });
    });
    it("on the Sunday after the flyer's week there is no 'read again' (no flyer is listed then, a download would find none)", () => {
      const sunday = "2026-12-06";
      const before = { tried: `${CURRENT}@lidl@1`, attempt: { day: "2026-12-04", result: "ok" as const } };
      expect(model(before, sunday)?.again).toBe(false);
      expect(model(before, "2026-12-07")?.again).toBe(false);
    });
    it("when the week of the flyer that was read cannot be told there is no wrong claim: the main button is due", () => {
      expect(model({ tried: "aktionsprospekt-x@lidl@1", attempt: yesterday })).toMatchObject({
        again: false,
        due: true,
      });
    });
    it("fresh offers of an older parser or without a remembered flyer need no button", () => {
      expect(model({ fetched: "2026-12-01T09:00", week, attempt: yesterday }, "2026-12-02", true)).toMatchObject({
        due: false,
        again: false,
      });
    });
    it("with several Lidl stores there is at most one button: a due store wins over one that was read", () => {
      const two =
        "# Stores\n\n## Lidl A\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n- Region: 901\n\n## Lidl B\n- Chain: lidl\n- Market: DE90002 · Lidl, Beispielstr. 21, 12345 Musterstadt\n- Region: 901\n";
      const [a, b] = parseStoresNote(two).stores;
      const m = barModel(
        two,
        { [a.id]: note({ tried: `${CURRENT}@lidl@1`, attempt: yesterday }), [b.id]: note({}) },
        "2026-12-02",
      ).large;
      expect(m).toMatchObject({ due: true, again: false, today: false, target: b.id });
    });
  });
  it("has no large part without a Lidl store with a market", () => {
    expect(barModel("# Stores\n\n## Aldi\n- Chain: aldi-nord\n", {}, "2026-12-02").large).toBeUndefined();
  });
});
