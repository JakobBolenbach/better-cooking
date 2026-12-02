// Which stores an automatic try may ask (#238, ADR 0012 "When"): once a day per store, only when something is due, not after a refusal.
import { describe, expect, it } from "vitest";
import { autoSkip, autoStores, readAutoSwitch, readTries } from "../src/fetchAuto";
import type { CatalogHeader } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { parseStoresNote } from "../src/storesNote";

const TUE = "2026-12-08";
const store = parseStoresNote("## Aldi\n- Chain: aldi-nord\n").stores[0];
const note = (over: Partial<CatalogHeader> = {}): string =>
  formatCatalog(
    { header: { chain: "aldi-nord", sources: [], misses: [], ...over }, offers: [], regular: [] },
    "Aldi",
    "en",
  );
const freshNote = (attempt = { day: "2026-12-07", result: "ok" as const }) =>
  note({ fetched: "2026-12-07T10:00", week: { from: "2026-12-07", until: "2026-12-13" }, attempt });

describe("the switch and the tries of a device", () => {
  it("only a stored true is on", () => {
    expect([true, false, "true", 1, null, undefined].map(readAutoSwitch)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
  });
  it("keeps the tries of today, drops other days and junk", () => {
    expect(readTries({ a: TUE, b: "2026-12-07", c: 5, d: "x" }, TUE)).toEqual({ a: TUE });
    expect(readTries(["a"], TUE)).toEqual({});
    expect(readTries("a", TUE)).toEqual({});
    expect(readTries(null, TUE)).toEqual({});
  });
});

describe("autoSkip", () => {
  it("a Penny market without a postcode in its label is never asked (nothing is due that a fetch could do)", () => {
    const penny = parseStoresNote("## Penny\n- Chain: penny\n- Market: 530027 · Penny Hasporter Damm, Delmenhorst\n")
      .stores[0];
    expect(autoSkip(penny, "", [], TUE, {})).toBe("unavailable");
    expect(autoStores([penny], {}, [], TUE, {}, [])).toEqual([]);
    const fixed = parseStoresNote(
      "## Penny\n- Chain: penny\n- Market: 530027 · Penny Hasporter Damm, 27749 Delmenhorst\n",
    ).stores[0];
    expect(autoSkip(fixed, "", [], TUE, {})).toBeUndefined();
  });
  it("a store without a note is asked: the offers are due", () => {
    expect(autoSkip(store, "", [], TUE, {})).toBeUndefined();
  });
  it("a store whose offers are fresh and nothing else due is not asked", () => {
    expect(autoSkip(store, freshNote(), [], TUE, {})).toBe("nothing-due");
  });
  it("a store whose offers are from last week is asked", () => {
    const old = note({
      fetched: "2026-11-30T10:00",
      week: { from: "2026-11-30", until: "2026-12-06" },
      attempt: { day: "2026-11-30", result: "ok" },
    });
    expect(autoSkip(store, old, [], TUE, {})).toBeUndefined();
  });
  it("a list item without a regular price makes a store with fresh offers due", () => {
    expect(autoSkip(store, freshNote(), [{ key: "milch", name: "Milch" }], TUE, {})).toBeUndefined();
  });
  it("one try a day: the device's try today, and the note's attempt today whatever its result", () => {
    expect(autoSkip(store, "", [], TUE, { [store.id]: TUE })).toBe("tried");
    for (const result of ["ok", "offline", "error"] as const)
      expect(autoSkip(store, note({ attempt: { day: TUE, result } }), [], TUE, {})).toBe("attempted");
  });
  it("after a refusal or a changed page: nothing for 7 days, then asked again", () => {
    for (const result of ["blocked", "changed"] as const) {
      const n = (day: string) => note({ attempt: { day, result } });
      expect(autoSkip(store, n("2026-12-02"), [], TUE, {})).toBe("paused");
      expect(autoSkip(store, n("2026-12-01"), [], TUE, {})).toBeUndefined();
    }
  });
  it("a note that is not ours is left alone, a store without a market or an unknown chain is not asked", () => {
    expect(autoSkip(store, "my own notes", [], TUE, {})).toBe("not-ours");
    const penny = parseStoresNote("## Penny\n- Chain: penny\n").stores[0];
    expect(autoSkip(penny, "", [], TUE, {})).toBe("unavailable");
    const rewe = parseStoresNote("## Rewe\n- Chain: rewe\n").stores[0];
    expect(autoSkip(rewe, "", [], TUE, {})).toBe("unavailable");
  });
  it("force is never passed on: an automatic try always honours freshness", () => {
    expect(autoSkip(store, freshNote(), [], TUE, {}, { force: true })).toBe("nothing-due");
  });
});

describe("autoStores", () => {
  it("keeps the stores that may be asked, in order", () => {
    const stores = parseStoresNote(
      "## A\n- Chain: aldi-nord\n\n## B\n- Chain: aldi-nord\n\n## C\n- Place: x\n",
    ).stores.filter((s) => s.chain);
    const [a, b] = stores;
    expect(autoStores(stores, { [a.id]: freshNote() }, [], TUE, {}, [])).toEqual([b]);
    expect(autoStores(stores, {}, [], TUE, { [b.id]: TUE }, [])).toEqual([a]);
  });
});
