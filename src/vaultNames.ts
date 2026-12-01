// "Is this path taken?" and "where is this folder?" for every place that picks a new file name. The file systems of
// Windows, macOS and iOS ignore case and Unicode form, while `getAbstractFileByPath` does not, so names are compared
// among the children of the parent folder. Folders and files in another spelling are used as they are, never created
// twice; with several spellings the exact name wins, otherwise the first by name (the same answer every time).
import { normalizePath, type TAbstractFile, type TFile, type TFolder, type Vault } from "obsidian";
import { firstFree, joinPath, nameKey, nameTaken } from "./folder";

type Lookup = Pick<Vault, "getAbstractFileByPath" | "getFolderByPath" | "getRoot">;
type Writer = Lookup & Pick<Vault, "createFolder" | "create">;

const isFolder = (f: TAbstractFile): f is TFolder => "children" in f;
const isFile = (f: TAbstractFile): f is TFile => !isFolder(f);

/** The item named `name`: the exact name, otherwise the first of the other spellings in name order. */
function bySpelling<T extends { name: string }>(items: readonly T[], name: string, exactOnly = false): T | undefined {
  const exact = items.find((c) => c.name === name);
  if (exact || exactOnly) return exact;
  const key = nameKey(name);
  return items
    .filter((c) => nameKey(c.name) === key)
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))[0];
}

/** The folder that holds `path` (any spelling of its folders); undefined if there is none. */
function parentFolder(vault: Lookup, path: string): TFolder | undefined {
  const cut = path.lastIndexOf("/");
  const parentPath = cut < 0 ? "" : findFolder(vault, path.slice(0, cut));
  if (parentPath === null) return undefined;
  return (parentPath ? vault.getFolderByPath(parentPath) : vault.getRoot()) ?? undefined;
}

/**
 * The existing folder at `path` in the spelling it has in the vault (any case, any Unicode form; an exact name wins
 * over another spelling); null if none. The first `exact` path (the recipe folder of the settings, which the overview
 * reads exactly) must match exactly.
 */
export function findFolder(vault: Lookup, path: string, exact = ""): string | null {
  const clean = normalizePath(path);
  if (!clean || clean === "/") return "";
  if (vault.getFolderByPath(clean)) return clean;
  const strict = exact ? normalizePath(exact).split("/").length : 0;
  let folder = vault.getRoot();
  let real = "";
  for (const [i, part] of clean.split("/").entries()) {
    const folders = folder.children.filter(isFolder);
    const next = bySpelling(folders, part, i < strict);
    if (!next) return null;
    folder = next;
    real = joinPath(real, next.name);
  }
  return real;
}

/**
 * The folder at `path` as it exists (see `findFolder`); only if none exists is it created. Returns its real path.
 * If creating fails because the folder appeared in the meantime, that folder is used.
 */
export async function ensureFolder(
  vault: Lookup & Pick<Vault, "createFolder">,
  path: string,
  exact = "",
): Promise<string> {
  const found = findFolder(vault, path, exact);
  if (found !== null) return found;
  const clean = normalizePath(path);
  const cut = clean.lastIndexOf("/");
  const parent = cut < 0 ? "" : await ensureFolder(vault, clean.slice(0, cut), exact);
  const real = joinPath(parent, clean.slice(cut + 1));
  try {
    await vault.createFolder(real);
  } catch (e) {
    const now = findFolder(vault, path, exact);
    if (now === null) throw e;
    return now;
  }
  return real;
}

/** Is `path` taken, also by a name that differs in case or Unicode form? */
export function pathTaken(vault: Lookup, rawPath: string): boolean {
  const path = normalizePath(rawPath);
  if (vault.getAbstractFileByPath(path)) return true;
  const parent = parentFolder(vault, path);
  return (
    !!parent &&
    nameTaken(
      parent.children.map((c) => c.name),
      path.slice(path.lastIndexOf("/") + 1),
    )
  );
}

/**
 * The existing file at `path` in the spelling it has in the vault (any case, any Unicode form in the name and in
 * its folders; an exact path wins); null if none.
 */
export function findFile(vault: Lookup, rawPath: string): TFile | null {
  const path = normalizePath(rawPath);
  const exact = vault.getAbstractFileByPath(path);
  if (exact) return isFile(exact) ? exact : null;
  const files = parentFolder(vault, path)?.children.filter(isFile) ?? [];
  return bySpelling(files, path.slice(path.lastIndexOf("/") + 1)) ?? null;
}

/** "Brot", otherwise "Brot 2", "Brot 3" … : the first note name in `dir` that is free. */
export const freeNoteName = (vault: Lookup, dir: string, base: string): string =>
  firstFree(
    (i) => (i === 1 ? base : `${base} ${i}`),
    (n) => pathTaken(vault, joinPath(dir, `${n}.md`)),
  );

/**
 * Creates the note `<dir>/<name>.md`. Obsidian's index can lag behind the disk (sync, another device, a file it has
 * not seen yet): if `create` fails and the index now shows the name as taken, it tries once more with the next free
 * name for `base`; any other error goes through.
 */
export async function createNote(vault: Writer, dir: string, name: string, base: string, text: string): Promise<TFile> {
  const path = normalizePath(joinPath(dir, `${name}.md`));
  try {
    return await vault.create(path, text);
  } catch (e) {
    if (!pathTaken(vault, path)) throw e;
    return vault.create(normalizePath(joinPath(dir, `${freeNoteName(vault, dir, base)}.md`)), text);
  }
}

/**
 * Changes a note with `change` in one step (`vault.process`), creating it (and its folder) from an empty text if missing; returns
 * the new text. Two calls at once (a double tap) or a note the index has just learned about: the note is there now and is changed.
 */
export async function changeNote(
  vault: Writer & Pick<Vault, "process">,
  path: string,
  change: (text: string) => string,
): Promise<string> {
  const file = findFile(vault, path);
  if (file) return vault.process(file, change);
  const cut = path.lastIndexOf("/");
  const dir = cut < 0 ? "" : await ensureFolder(vault, path.slice(0, cut));
  const real = normalizePath(joinPath(dir, path.slice(cut + 1)));
  const text = change("");
  try {
    await vault.create(real, text);
  } catch (e) {
    // Assumed: Obsidian checks for an existing file before it writes, so a failed `create` wrote nothing.
    const now = findFile(vault, real);
    if (!now) throw e;
    return vault.process(now, change);
  }
  return text;
}
