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

  it("names the limit: recipes at both places show the top ones, open jobs can stay open, the way out", async () => {
    await offerMove(plugin({ layout: "old", treeHasNotes: true, moves: true }) as never);
    expect(shown[0]).toContain("If recipes lie in both folders, the plugin shows the ones at the top");
    expect(shown[0]).toContain("Open jobs can stay open until you move the notes or start them again");
    expect(shown[0]).toContain("a fixed path");
    expect(shown[0]).not.toContain("stay in the folder that holds them");
  });

  it("names the same limit in German", async () => {
    setLanguage("de");
    await offerMove(plugin({ layout: "old", treeHasNotes: true, moves: true }) as never);
    expect(shown[0]).toContain("zeigt das Plugin die oben");
    expect(shown[0]).toContain("Offene Aufträge können offen bleiben");
    expect(shown[0]).toContain("fester Pfad");
    expect(shown[0]).not.toMatch(/[—–]/);
  });

  it("says nothing in the tree", async () => {
    await offerMove(plugin({ layout: "tree", treeHasNotes: true, moves: true }) as never);
    expect(shown).toEqual([]);
  });
});
