// Where the fetched-prices note of a store lives and what its link says (issue #238, ADR 0012, "Plugin writes added"): the file name is the
// store name with the characters `\ / : * ? " < > | # ^ [ ]` and the backtick replaced by a space, spaces folded and trimmed; two stores that give the same
// name get the market id appended. The store section's `- Prices:` line holds a link to the note; only the note's name is taken from it,
// never a folder, so a link can only ever point into the prices folder next to the Stores note. Pure, no Obsidian.
// Tested in tests/priceCatalogNames.test.ts.

import { foldName } from "./shopPrices";

/** The note name for a store name; "Store" for a name without any usable character. */
export function catalogBaseName(name: string): string {
  const t = [...name]
    .map((ch) => ((ch.codePointAt(0) ?? 0) < 32 ? " " : ch))
    .join("")
    .replace(/[\\/:*?"<>|#^[\]`]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    // A name of dots only is no file name.
    .replace(/^\.+$/, "");
  return t.slice(0, 80).trim() || "Store";
}

export interface NamedStore {
  id: string;
  name: string;
  /** The market id (the part of the `- Market:` line before " · "), when the store has one. */
  market?: string;
}

/** The market id of a `- Market: <id> · <label>` line: its first word (a Globus id is `<code>/<slug>`), or undefined when there is none. */
export function marketId(line: string | undefined): string | undefined {
  const id = line?.split("·")[0].trim();
  return id && /^[A-Za-z0-9_.-]{1,40}(?:\/[a-z0-9-]{1,60})?$/.test(id) ? id : undefined;
}

/** A store of the Stores note as the naming reads it. */
export const namedStore = (s: { id: string; name: string; market?: string }): NamedStore => ({
  id: s.id,
  name: s.name,
  market: marketId(s.market),
});

/** The note name per store id; stores with the same name (folded) get their market id appended, else a number. */
export function catalogNames(stores: readonly NamedStore[]): Map<string, string> {
  const out = new Map<string, string>();
  const groups = new Map<string, NamedStore[]>();
  for (const s of stores) {
    const key = foldName(catalogBaseName(s.name));
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const taken = new Set<string>();
  const give = (id: string, base: string) => {
    let name = base;
    for (let n = 2; taken.has(foldName(name)); n++) name = `${base} ${n}`;
    taken.add(foldName(name));
    out.set(id, name);
  };
  for (const group of groups.values()) {
    const several = group.length > 1;
    for (const s of group) {
      const base = catalogBaseName(s.name);
      give(s.id, several && s.market ? catalogBaseName(`${base} ${s.market}`) : base);
    }
  }
  return out;
}

/** The note name a `- Prices: [[Preise/Aldi Nord|alias]]` line points to; undefined for anything that is no single link. */
export function linkBase(value: string | undefined): string | undefined {
  const m = /^\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]$/.exec((value ?? "").trim());
  const last = m?.[1].split("/").pop()?.replace(/\.md$/i, "").trim();
  return last ? catalogBaseName(last) : undefined;
}

/** The link for the `- Prices:` line: `[[Preise/Aldi Nord]]`. */
export const catalogLink = (base: string, folder: string): string => `[[${folder}/${base}]]`;

/** The line's link pointed at another note: the folder part of the old link stays, only its name changes. */
export function retargetLink(value: string, base: string, folder: string): string {
  const m = /^\[\[([^\]|#]*\/)?[^\]|#/]*([#|][^\]]*)?\]\]$/.exec(value.trim());
  return m ? `[[${m[1] ?? ""}${base}${m[2] ?? ""}]]` : catalogLink(base, folder);
}
