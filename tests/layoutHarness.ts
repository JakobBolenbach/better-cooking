// A plugin with a fake vault for the tests of the layout (ADR 0015): the real ListNotes, CardsService and StoresNotes on it, the settings in memory,
// the device-local memory of a new install, and `layoutReady`. The test file must mock "obsidian" with a `TFile` class (see tests/cardsListFiles.test.ts).
import { vi } from "vitest";
import { CardsService } from "../src/cardsService";
import { ListNotes } from "../src/listNotes";
import { DEFAULTS, type Settings } from "../src/settings";
import { StoresNotes } from "../src/storesService";
import { fakeVault } from "./vaultFake";

export interface LayoutSetup {
  settings?: Partial<Settings>;
  lang?: "de" | "en";
  /** The device-local memory "a new install the vault has not decided yet". */
  newInstall?: boolean;
  /** Obsidian's `workspace.layoutReady`; default: ready. */
  ready?: boolean;
}

/** `existing`: paths, or paths with their text. A device with an explicit recipe folder or typed paths passes `folderAuto: false` and the keys. */
export function layoutSetup(
  existing: string[] | Record<string, string>,
  o: LayoutSetup = {},
  shared?: ReturnType<typeof fakeVault>,
) {
  const v = shared ?? fakeVault(existing);
  const memory = { value: o.newInstall ? "1" : (null as unknown) };
  const memoryStore = { load: () => memory.value, save: (x: unknown) => void (memory.value = x) };
  const workspace = { layoutReady: o.ready ?? true, getLeaf: () => ({ openFile: vi.fn(async () => undefined) }) };
  const save = vi.fn(async (c: object) => void Object.assign(plugin.settings, c));
  const plugin = {
    app: {
      vault: v.vault,
      workspace,
      metadataCache: { getFileCache: () => ({ frontmatter: undefined }) },
    },
    settings: { ...DEFAULTS, ...o.settings },
    noteLang: () => o.lang ?? "en",
    noteFormat: () => ({ fields: { type: "typ" } }),
    newInstallMemory: memoryStore,
    layoutFlipped: vi.fn(),
    save,
    resolvedFolder: () => lists.layout.recipeFolder(),
  };
  const lists = new ListNotes(plugin as never);
  const cards = new CardsService({
    app: plugin.app as never,
    noteLang: plugin.noteLang,
    lists,
    own: () => plugin.settings.cardsNote,
    pin: (cardsNote) => (lists.pinnable("cardsNote", cardsNote) ? save({ cardsNote }) : undefined),
  });
  const stores = new StoresNotes({
    app: plugin.app as never,
    noteLang: plugin.noteLang,
    lists,
    pin: (storesNote) => save({ storesNote }),
  });
  return { ...v, lists, plugin, save, cards, stores, memory, workspace, vaultFake: v };
}

export const LIST = "## Obst\n- [ ] Äpfel\n- [ ] Birnen\n";
export const ONE = "- [ ] Milch\n";
export const CARD = "# Loyalty cards\n\n## Shop\n- Number: 4006381333931\n- Type: EAN-13\n";
