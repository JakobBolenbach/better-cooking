// The notice about the move command (ADR 0015): shown at start and when the layout turns at run time, "two places" once per session. Self-written data.
import { beforeEach, describe, expect, it, vi } from "vitest";

const shown: string[] = [];
vi.mock("obsidian", () => {
  class Notice {
    constructor(message?: string) {
      shown.push(message ?? "");
    }
  }
  return { Notice };
});

import { offerMove } from "../src/moveOfferService";
import { setLanguage } from "../src/i18n";

function plugin(o: { layout: "old" | "tree"; treeHasNotes: boolean; moves: boolean }) {
  const store = new Map<string, string>();
  return {
    app: {
      loadLocalStorage: (k: string) => store.get(k) ?? null,
      saveLocalStorage: (k: string, v: string | null) => void (v === null ? store.delete(k) : store.set(k, v)),
    },
    mover: { plan: async () => ({ items: o.moves ? [{ collision: undefined }] : [] }) },
    lists: { layout: { current: () => o.layout, treeHasNotes: () => o.treeHasNotes } },
  };
}

describe("offerMove", () => {
  beforeEach(() => {
    shown.length = 0;
    setLanguage("en");
  });

  it("says 'two places' once per session, however often the layout turns", async () => {
    const p = plugin({ layout: "old", treeHasNotes: true, moves: true });
    await offerMove(p as never);
    await offerMove(p as never);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toContain("two places");
  });

  it("names the limit: recipes and open jobs stay in the folder that holds them", async () => {
    await offerMove(plugin({ layout: "old", treeHasNotes: true, moves: true }) as never);
    expect(shown[0]).toContain("open jobs stay in the folder that holds them");
  });

  it("says nothing in the tree", async () => {
    await offerMove(plugin({ layout: "tree", treeHasNotes: true, moves: true }) as never);
    expect(shown).toEqual([]);
  });
});
