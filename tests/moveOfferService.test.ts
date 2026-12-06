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

  it("names the limit without promising what the command cannot do (EN)", async () => {
    await offerMove(plugin({ layout: "old", treeHasNotes: true, moves: true }) as never);
    expect(shown[0]).toContain("does not merge two recipe folders");
    expect(shown[0]).toContain("put them together by hand first");
    expect(shown[0]).toContain("shows the recipes at the top and not those in the folder");
    expect(shown[0]).toContain("can stay open");
    expect(shown[0]).toContain("a fixed path");
    expect(shown[0]).not.toMatch(/until you move|start them again|The way out is the command/);
    expect(shown[0]).not.toMatch(/[—–]/);
  });

  it("names the same limit in German", async () => {
    setLanguage("de");
    await offerMove(plugin({ layout: "old", treeHasNotes: true, moves: true }) as never);
    expect(shown[0]).toContain("führt zwei Rezeptordner nicht zusammen");
    expect(shown[0]).toContain("von Hand zusammen");
    expect(shown[0]).toContain("zeigt das Plugin die Rezepte oben und nicht die im Ordner");
    expect(shown[0]).toContain("kann offen bleiben");
    expect(shown[0]).toContain("fester Pfad");
    expect(shown[0]).not.toMatch(/bis du die Notizen verschiebst|neu startest|Der Ausweg ist der Befehl/);
    expect(shown[0]).not.toMatch(/[—–]/);
  });

  it("says nothing in the tree", async () => {
    await offerMove(plugin({ layout: "tree", treeHasNotes: true, moves: true }) as never);
    expect(shown).toEqual([]);
  });
});
