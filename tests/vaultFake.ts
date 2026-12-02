// A vault on a case-insensitive file system (Windows, macOS): lookups are exact, `create` is not. Shared by the tests
// of the name helpers. Folders may appear in two spellings when the vault is built (the fake does not check them);
// files only with `caseSensitive` (a Linux vault), otherwise a second spelling of a file is "File already exists.". The test file must replace "obsidian" with a mock that has a `TFile` class.
import { TFile } from "obsidian";

export interface VaultFakeOptions {
  /** Creating a note (.md) fails with "Disk full.". */
  failNote?: boolean;
  /** Paths (or paths with their text) that appear after the first check, when `create` is called (another device wrote them). */
  race?: string[] | Record<string, string>;
  /** Files whose names differ only in case or Unicode form may exist side by side (Linux). */
  caseSensitive?: boolean;
  /** The second `create` fails with "File already exists.". */
  secondFails?: boolean;
}

/** `existing`: paths, or paths with their text. */
export function fakeVault(existing: string[] | Record<string, string>, o: VaultFakeOptions = {}) {
  const files = new Map<string, TFile>();
  const folders = new Set<string>();
  const texts = new Map<string, string>();
  const created: string[] = [];
  const key = (p: string) => p.normalize("NFC").toLowerCase();
  const parentOf = (p: string) => p.slice(0, Math.max(p.lastIndexOf("/"), 0));
  const add = (p: string, text = "") => {
    if (!o.caseSensitive && [...files.keys()].some((k) => key(k) === key(p))) throw new Error("File already exists.");
    if (o.failNote && p.endsWith(".md")) throw new Error("Disk full.");
    const f = new (TFile as unknown as new (p: string) => TFile)(p);
    files.set(p, f);
    texts.set(p, text);
    return f;
  };
  const initial = Array.isArray(existing) ? Object.fromEntries(existing.map((p) => [p, ""])) : existing;
  for (const [p, text] of Object.entries(initial)) {
    add(p, text);
    for (let i = p.indexOf("/"); i > 0; i = p.indexOf("/", i + 1)) folders.add(p.slice(0, i));
  }
  const folder = (dir: string): { name: string; children: unknown[] } => ({
    name: dir.split("/").pop()!,
    get children() {
      const subs = [...folders].filter((f) => parentOf(f) === dir && f !== dir).map(folder);
      return [...[...files.values()].filter((f) => parentOf(f.path) === dir), ...subs];
    },
  });
  let creates = 0;
  const vault = {
    getAbstractFileByPath: (p: string) => files.get(p) ?? null,
    getFileByPath: (p: string) => files.get(p) ?? null,
    getFolderByPath: (p: string) => (folders.has(p) ? folder(p) : null),
    getRoot: () => folder(""),
    createFolder: async (p: string) => {
      if ([...folders].some((f) => key(f) === key(p))) throw new Error("Folder already exists.");
      folders.add(p);
      created.push(p);
    },
    create: async (p: string, text = "") => {
      await Promise.resolve(); // writing takes time: a second call can start meanwhile
      if (o.secondFails && ++creates === 2) throw new Error("File already exists.");
      const race = Array.isArray(o.race) ? Object.fromEntries(o.race.map((r) => [r, ""])) : (o.race ?? {});
      o.race = undefined;
      Object.entries(race).forEach(([r, text]) => add(r, text));
      return add(p, text);
    },
    createBinary: async (p: string) => add(p),
    process: async (f: TFile, change: (t: string) => string) => {
      const text = change(texts.get(f.path) ?? "");
      texts.set(f.path, text);
      return text;
    },
    cachedRead: async (f: TFile) => texts.get(f.path) ?? "",
    read: async (f: TFile) => texts.get(f.path) ?? "",
  };
  return { vault, files, folders, texts, created };
}
