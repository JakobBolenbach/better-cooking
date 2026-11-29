// Undo of "Fetch again" and feedback (#176): the file comes back exactly as it was, with the frontmatter, the remembered
// cover address goes back and a downloaded cover goes to the trash unless something links to it.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));
vi.mock("../src/notice", () => import("./stubs/obsidianFake"));

import { TFile } from "obsidian";
import { actions, notices } from "./stubs/obsidianFake";
import { offerRefetchUndo, undoRefetch } from "../src/refetchUndo";
import { setLanguage } from "../src/i18n";
import type BetterCookingPlugin from "../src/main";

const NOTE = "Rezepte/A.md";
const COVER = "Rezepte/Bilder/A Titelbild.webp";
const mk = (p: string) => new (TFile as unknown as new (p: string) => TFile)(p);

function setup(text: string, links: Record<string, Record<string, number>> = {}) {
  const note = mk(NOTE);
  const cover = mk(COVER);
  const state = { text, trashed: [] as string[], coverUrls: { [NOTE]: "https://x/new.jpg" } as Record<string, string> };
  const plugin = {
    settings: {
      get coverUrls() {
        return state.coverUrls;
      },
    },
    save: async (s: { coverUrls: Record<string, string> }) => void (state.coverUrls = s.coverUrls),
    app: {
      vault: {
        process: async (_f: TFile, fn: (t: string) => string) => void (state.text = fn(state.text)),
        getAbstractFileByPath: (p: string) => (p === NOTE ? note : p === COVER ? cover : null),
      },
      metadataCache: { resolvedLinks: links },
      fileManager: { trashFile: async (f: TFile) => void state.trashed.push(f.path) },
    },
  } as unknown as BetterCookingPlugin;
  return { plugin, note, state };
}

const before = "---\ntyp: rezept\nbild: alt\nimport: fertig\n---\n# A\n\n## Zutaten\n- 1 Ei\n";
const after = "---\ntyp: rezept\nbild: neu\nimport: fertig\n---\n# A neu\n\n## Zutaten\n- 2 Eier\n";

beforeEach(() => {
  setLanguage("de");
  notices.length = 0;
  actions.length = 0;
});

describe("undoRefetch", () => {
  it("writes the file back exactly, restores the cover address and trashes the new cover", async () => {
    const s = setup(after);
    const merged = { before, after, cover: COVER, coverWas: "https://x/old.jpg" };
    expect(await undoRefetch(s.plugin, s.note, merged)).toBe(true);
    expect(s.state.text).toBe(before);
    expect(s.state.coverUrls[NOTE]).toBe("https://x/old.jpg");
    expect(s.state.trashed).toEqual([COVER]);
  });

  it("forgets the address if there was none, and keeps a cover that something links to", async () => {
    const s = setup(after, { "Rezepte/B.md": { [COVER]: 1 } });
    expect(await undoRefetch(s.plugin, s.note, { before, after, cover: COVER })).toBe(true);
    expect(NOTE in s.state.coverUrls).toBe(false);
    expect(s.state.trashed).toEqual([]);
  });

  it("ignores the stale cache entry of the note itself: only the restored text counts", async () => {
    const s = setup(after, { [NOTE]: { [COVER]: 1 } });
    expect(await undoRefetch(s.plugin, s.note, { before, after, cover: COVER })).toBe(true);
    expect(s.state.trashed).toEqual([COVER]);
  });

  it("does nothing if the note changed since", async () => {
    const s = setup(after + "- Salz\n");
    expect(await undoRefetch(s.plugin, s.note, { before, after, cover: COVER })).toBe(false);
    expect(s.state.text).toBe(after + "- Salz\n");
    expect(s.state.trashed).toEqual([]);
    expect(s.state.coverUrls[NOTE]).toBe("https://x/new.jpg");
  });

  it("the notice offers Undo and says 'Änderung zurückgenommen.'", async () => {
    const s = setup(after);
    offerRefetchUndo(s.plugin, NOTE, "Aktualisiert: A", { before, after });
    expect(notices).toEqual(["Aktualisiert: A"]);
    actions[0].run();
    await vi.waitFor(() => expect(notices).toContain("Änderung zurückgenommen."));
    expect(s.state.text).toBe(before);
  });
});
