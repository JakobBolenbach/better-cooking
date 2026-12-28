// Which chains an automatic try may ask (#238, ADR 0012 "When", D14): once a day per chain, only when something is due, not after a refusal.
import { describe, expect, it } from "vitest";
import { chainTargets, type ChainTarget } from "../src/chainUse";
import { autoChains, autoSkip, largeLeftOut, readAutoSwitch, readTries } from "../src/fetchAuto";
import type { CatalogHeader } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";

const TUE = "2026-12-08";
const targetOf = (text: string) => chainTargets(text, {}, TUE)[0];
const store = targetOf(
  "## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n",
);
const note = (over: Partial<CatalogHeader> = {}): string =>
  formatCatalog(
    { header: { chain: "aldi-nord", format: "chain", sources: [], misses: [], ...over }, offers: [], regular: [] },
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
  it("a Penny market without a postcode in its label is asked like any other", () => {
    const penny = targetOf("## Penny\n- Chain: penny\n- Market: 555561 · Penny, Weg 9, Köln\n");
    expect(autoSkip(penny, "", [], TUE, {})).toBeUndefined();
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
    const penny = targetOf(
      "## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny | | | | yes |\n",
    );
    expect(autoSkip(penny, "", [], TUE, {})).toBe("unavailable");
    const rewe = targetOf(
      "## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Rewe | Rewe | | | | yes |\n",
    );
    expect(autoSkip(rewe, "", [], TUE, {})).toBe("unavailable");
  });
  it("force is never passed on: an automatic try always honours freshness", () => {
    expect(autoSkip(store, freshNote(), [], TUE, {}, { force: true })).toBe("nothing-due");
  });
});

describe("autoChains", () => {
  it("keeps the chains that may be asked, in order", () => {
    const targets = chainTargets(
      "## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | A | | | | yes |\n| Aldi Süd | B | | | | yes |\n\n## C\n- Place: x\n",
      {},
      TUE,
    );
    expect(targets.map((t) => t.id)).toEqual(["aldi-nord", "aldi-sued"]);
    const [a, b] = targets;
    expect(autoChains(targets, { [a.id]: freshNote() }, [], TUE, {}, [])).toEqual([b]);
    expect(autoChains(targets, {}, [], TUE, { [b.id]: TUE }, [])).toEqual([a]);
  });
  it("two stores of one chain are one chain: one try a day, one note", () => {
    const targets = chainTargets(
      "## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | A | | | | yes |\n| Aldi Nord | B | | | | yes |\n",
      {},
      TUE,
    );
    expect(targets).toHaveLength(1);
    expect(autoChains(targets, {}, [], TUE, { "aldi-nord": TUE }, [])).toEqual([]);
  });
  it("a chain that still has a note per store of the beta waits for the migration", () => {
    const targets = chainTargets(
      "## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | A | | | | yes |\n",
      {},
      TUE,
    );
    expect(autoChains(targets, {}, [], TUE, {}, [], new Set(["aldi-nord"]))).toEqual([]);
    expect(autoSkip(targets[0], "", [], TUE, {}, {}, new Set(["aldi-nord"]))).toBe("migrate");
    // a note of the beta at the chain's own path (marker, no `format: chain`) is old too
    const beta = note({
      format: undefined,
      fetched: "2026-12-07T10:00",
      week: { from: "2026-12-07", until: "2026-12-13" },
    });
    expect(autoSkip(targets[0], beta, [], TUE, {})).toBe("migrate");
    expect(autoSkip(targets[0], freshNote(), [], TUE, {})).toBe("nothing-due");
  });
});

describe("the big flyer this device leaves out (#717: the run and the bar ask the same)", () => {
  const target = (large?: true) => ({ chain: large ? { large } : {} }) as unknown as ChainTarget;
  const hold = { has: () => false, add: () => undefined, clear: () => undefined, active: () => false };
  const out = (device: { mobile?: boolean; largeConfirmed?: boolean; held?: boolean }, t = target(true)) =>
    largeLeftOut(
      {
        mobile: device.mobile === true,
        largeConfirmed: device.largeConfirmed !== false,
        hold: { ...hold, active: () => device.held === true },
      },
      "2026-12-28",
    )(t);
  it("is left out on a phone, without the confirmed paragraph and while held; other chains never", () => {
    expect(out({})).toBe(false);
    expect([out({ mobile: true }), out({ largeConfirmed: false }), out({ held: true })]).toEqual([true, true, true]);
    expect(out({ mobile: true }, target())).toBe(false);
  });
});
