import { describe, expect, it } from "vitest";
import { barModel } from "../src/fetchBar";
import { isLarge, storesForRun } from "../src/fetchLarge";
import { parseStoresNote } from "../src/storesNote";

const STORES =
  "# Stores\n\n## Aldi\n- Chain: aldi-nord\n\n## Lidl Musterstadt\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n- Region: 5\n\n## Lidl ohne Markt\n- Chain: lidl\n\n## Hand\n- Place: Köln\n";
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
    });
  });
  it("has no large part without a Lidl store with a market", () => {
    expect(barModel("# Stores\n\n## Aldi\n- Chain: aldi-nord\n", {}, "2026-12-02").large).toBeUndefined();
  });
});
