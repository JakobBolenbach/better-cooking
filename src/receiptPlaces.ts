// Where receipts lie (ADR 0014 "Receipt notes", ADR 0015 point 7): the automatic place of each layout, in the name of either note language, the set
// of places the readers look at, and the folder a new receipt is written to (the setting, else the layout's place, else the other layout's place when
// only that one holds a marked receipt). Pure, no Obsidian; the facts (which folder exists, which holds a marked note) come in as functions.
// Tested in tests/receiptPlaces.test.ts.
import { joinPath, nameKey } from "./folder";
import { PRIVATE_FOLDER, TREE_FOLDER, type Layout } from "./layout";
import type { NoteLang } from "./noteFormat";

/** The receipts folder inside `Privat/`, and the optional folder of kept originals beside it, per note language. */
export const RECEIPTS_FOLDER: Record<NoteLang, string> = { en: "Receipts", de: "Kassenbons" };
export const ATTACHMENTS_FOLDER: Record<NoteLang, string> = { en: "Attachments", de: "Anhänge" };

const LANGS: readonly NoteLang[] = ["de", "en"];

/**
 * The automatic receipts folder of a layout in one note language: `Better Cooking/Privat/Kassenbons` in the tree; in the old layout `Privat/Kassenbons`
 * inside `base`, the folder of the shopping list note ("" at the top of the vault; owner decision of 09.12.2026, ADR 0015 point 7).
 */
export const autoPlace = (layout: Layout, lang: NoteLang, base = ""): string =>
  joinPath(layout === "tree" ? TREE_FOLDER : cleanPath(base), joinPath(PRIVATE_FOLDER[lang], RECEIPTS_FOLDER[lang]));

/** The same place in both note languages, `lang` first. */
export const autoPlaces = (layout: Layout, lang: NoteLang, base = ""): string[] =>
  [lang, ...LANGS.filter((l) => l !== lang)].map((l) => autoPlace(layout, l, base));

/** The automatic places of the old layout in both languages: beside the shopping list (`base`), then at the top of the vault. One list for the readers and the originals. */
const oldPlaces = (lang: NoteLang, base: string): string[] => [
  ...autoPlaces("old", lang, base),
  ...autoPlaces("old", lang),
];

const cleanPath = (p: string): string =>
  p
    .trim()
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/^\/|\/$/g, "");

/** The path a user typed for the receipts folder: slashes only, no `.` or `..` parts, no leading or trailing slash; "" stays "" (automatic). */
export const cleanReceiptsPath = (input: string): string =>
  cleanPath(input)
    .split("/")
    .map((part) => part.trim())
    .filter((part) => part && part !== "." && part !== "..")
    .join("/");

const inside = (inner: string, outer: string): boolean => {
  const a = nameKey(inner);
  const b = nameKey(outer);
  return a === b || a.startsWith(`${b}/`);
};

/** Places that equal another place or lie inside it drop out: reading is recursive, so the outer folder covers them. The first of equal places stays. */
export function dropNested(places: readonly string[]): string[] {
  const all = places.map(cleanPath).filter(Boolean);
  return all.filter((p, i) => !all.some((q, j) => j !== i && inside(p, q) && (!inside(q, p) || j < i)));
}

/**
 * The places the four readers read: the setting (if set) and the automatic places in both languages, whatever the layout is now: the tree's, the old
 * one beside the shopping list (`base`) and the old one at the top, where a beta saved receipts (only read there, see `writeFolder`).
 */
export function placeSet(explicit: string, lang: NoteLang, base = ""): string[] {
  return dropNested([explicit, ...autoPlaces("tree", lang), ...oldPlaces(lang, base)]);
}

/** The top-level folders whose marked notes make the layout old (ADR 0015 candidate (d)). */
export const evidenceFolders = (): string[] => LANGS.map((l) => autoPlace("old", l));

export interface FolderFacts {
  /** The path the user typed ("" while automatic). */
  explicit: string;
  layout: Layout;
  lang: NoteLang;
  /** The folder of the shopping list note ("" at the top): the old layout's place lies inside it. */
  base: string;
  /** The folder exists in the vault. */
  exists: (path: string) => boolean;
  /** The folder holds a note with the marker; a note whose head is not read yet counts as marked. */
  holds: (path: string) => boolean;
}

/**
 * The folder a new receipt goes to. An explicit path always wins. Otherwise the layout's place, unless it holds no marked receipt and the other
 * layout's place does (then that one, never pinned); a folder is created at the layout's place only when neither holds one. In each place the
 * spelling that holds a receipt wins, then one that exists, then the note language's. The old place at the top of the vault is never written to when
 * the list lies in a subfolder, even if only that one holds receipts.
 */
export function writeFolder(f: FolderFacts): string {
  const explicit = cleanPath(f.explicit);
  if (explicit) return explicit;
  const spell = (layout: Layout): { path: string; holds: boolean } => {
    const names = autoPlaces(layout, f.lang, f.base);
    const holding = names.find((n) => f.holds(n));
    return { path: holding ?? names.find((n) => f.exists(n)) ?? names[0], holds: holding !== undefined };
  };
  const own = spell(f.layout);
  if (own.holds) return own.path;
  const other = spell(f.layout === "tree" ? "old" : "tree");
  return other.holds ? other.path : own.path;
}

/**
 * The folder of kept originals. At an automatic place (`.../Privat/Kassenbons`, either language, the tree's or the old one beside the shopping list
 * `base` or at the top) `Anhänge`/`Attachments` lies beside the receipts folder, in the language of its name. A folder the user named gets it inside,
 * in the note language: its parent may be the vault's own attachments folder or hold other notes, and the originals (card digits, TSE data) belong
 * where the user excludes the receipts from sync.
 */
export function attachmentsFolder(receiptsFolder: string, lang: NoteLang, base = ""): string {
  const clean = cleanPath(receiptsFolder);
  const key = nameKey(clean);
  const auto = [...autoPlaces("tree", "de"), ...oldPlaces("de", base)].some((p) => nameKey(p) === key);
  if (!auto) return joinPath(clean, ATTACHMENTS_FOLDER[lang]);
  const cut = clean.lastIndexOf("/");
  const own = LANGS.find((l) => nameKey(RECEIPTS_FOLDER[l]) === nameKey(clean.slice(cut + 1)));
  return joinPath(clean.slice(0, cut), ATTACHMENTS_FOLDER[own ?? lang]);
}
