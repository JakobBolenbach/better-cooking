// Folders for the guide (#195): which notes look like recipes, how many each folder holds, and the list in the order the
// guide shows it. Pure, tests in tests/setupFolders.test.ts.
import { tr } from "./i18n";
import { isRecipeFile, nameKey } from "./folder";
import { FIELD_PRESETS, NOTE_WORDS, type Fields } from "./noteFormat";

/** What the metadata cache knows about a note. */
export interface NoteInfo {
  path: string;
  frontmatter?: Record<string, unknown>;
  /** Headings of the note (any level). */
  headings?: string[];
}

const TYPES = new Set<string>([NOTE_WORDS.de.type, NOTE_WORDS.en.type]);
const INGREDIENT_HEADINGS = new Set([NOTE_WORDS.de.ingredients, NOTE_WORDS.en.ingredients].map((w) => w.toLowerCase()));

/**
 * Does a note look like a recipe? Its field "type" says recipe (German or English, or the user's own name of the
 * field), or it has a heading "Ingredients" / "Zutaten". The same words the plugin writes and reads.
 */
export function looksLikeRecipe(n: NoteInfo, fields: Fields = FIELD_PRESETS.de): boolean {
  const fm = n.frontmatter ?? {};
  const names = new Set([fields.type, FIELD_PRESETS.de.type, FIELD_PRESETS.en.type]);
  for (const name of names) {
    const v = fm[name];
    if (typeof v === "string" && TYPES.has(v.trim().toLowerCase())) return true;
  }
  return (n.headings ?? []).some((h) => INGREDIENT_HEADINGS.has(h.trim().toLowerCase()));
}

export interface FolderCount {
  /** Path as Obsidian stores it; "" is the top level of the vault. */
  path: string;
  recipes: number;
}

/**
 * Recipe-like notes per folder, counting what the view would read (Markdown directly in the folder, no README or
 * AGENTS, no list note). `folders`: every folder of the vault (they appear with 0 when empty); the top level only if
 * it holds recipes. Folders that start with a dot (`.obsidian`, `.trash`) are left out.
 */
export function countRecipes(
  notes: readonly NoteInfo[],
  folders: readonly string[],
  isList: (path: string) => boolean,
  fields?: Fields,
): FolderCount[] {
  const counts = new Map<string, number>();
  for (const f of folders) counts.set(f, 0);
  for (const n of notes) {
    const cut = n.path.lastIndexOf("/");
    const parent = cut < 0 ? "" : n.path.slice(0, cut);
    if (!isRecipeFile(n.path, parent) || isList(n.path) || !looksLikeRecipe(n, fields)) continue;
    counts.set(parent, (counts.get(parent) ?? 0) + 1);
  }
  return [...counts]
    .filter(([path, n]) => (path === "" ? n > 0 : !path.split("/").some((part) => part.startsWith("."))))
    .map(([path, recipes]) => ({ path, recipes }));
}

/**
 * The list the guide shows: the folder with the most recipe notes first, then by name; the folder of the settings is
 * always in it (also when it does not exist yet, then it is the first of the empty ones).
 */
export function rankFolders(counts: readonly FolderCount[], current: string): FolderCount[] {
  const all = counts.some((c) => c.path === current) ? [...counts] : [...counts, { path: current, recipes: 0 }];
  return all.sort(
    (a, b) =>
      b.recipes - a.recipes ||
      Number(b.path === current) - Number(a.path === current) ||
      (nameKey(a.path) < nameKey(b.path) ? -1 : nameKey(a.path) > nameKey(b.path) ? 1 : 0),
  );
}

/**
 * The folders the select offers: those with recipe notes, the folder of the settings and the default one (also when it
 * does not exist yet), in the order of `ranked`, at most `max` like the settings tab's suggestions (these two always stay).
 */
export function folderChoices(
  ranked: readonly FolderCount[],
  current: string,
  fallback: string,
  max = 50,
): FolderCount[] {
  const must = (c: FolderCount) => c.path === current || c.path === fallback;
  const base = ranked.filter((c) => c.recipes > 0 || must(c));
  const all = base.some((c) => c.path === fallback) ? base : [...base, { path: fallback, recipes: 0 }];
  const room = Math.max(0, max - all.filter(must).length);
  let free = room;
  return all.filter((c) => must(c) || free-- > 0);
}

export const folderName = (path: string) => path || tr("setupFolderTop");

/** The option text of a folder: its name and how many recipes it holds. */
export function folderLabel(f: FolderCount & { exists: boolean }): string {
  const path = folderName(f.path);
  if (!f.exists) return tr("setupFolderOptionMissing", { path });
  if (f.recipes === 0) return tr("setupFolderOptionNone", { path });
  return f.recipes === 1 ? tr("setupFolderOptionOne", { path }) : tr("setupFolderOptionMany", { path, n: f.recipes });
}
