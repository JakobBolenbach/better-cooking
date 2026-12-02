// The file name of a fetched-prices note and the market id of a `- Market:` line (issue #238, ADR 0012 D1): the name is the chain's display
// name with the characters `\ / : * ? " < > | # ^ [ ]` and the backtick replaced by a space, spaces folded and trimmed. There is no market id in
// the name and no link to the note any more (the notes are per chain, found by that name). Pure, no Obsidian.
// Tested in tests/priceCatalogNames.test.ts.

/** The note name for a name; "Store" for a name without any usable character. */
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

/** The market id of a `- Market: <id> · <label>` line: its first word (a Globus id is `<code>/<slug>`), or undefined when there is none. */
export function marketId(line: string | undefined): string | undefined {
  const id = line?.split("·")[0].trim();
  return id && /^[A-Za-z0-9_.-]{1,40}(?:\/[a-z0-9-]{1,60})?$/.test(id) ? id : undefined;
}
