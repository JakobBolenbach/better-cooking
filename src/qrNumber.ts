// How the content of a QR code is kept in the cards note (issue #413, ADR 0017): exactly reversible. The code shown full screen must
// encrypt the text that was read, so the usual defusing (zero-width spaces, a space after "<", a backslash before a backtick) is not
// used for this type: it would change the text. Instead the few characters that could act in a note (links, inline code, Dataview
// fields, comments, HTML, addresses that start an action) and every control or direction character (also GS, the separator of GS1
// codes, and line breaks) are written as `%XX` (`%uXXXX` above 255), and read back exactly. Pure, tested in tests/qrNumber.test.ts.

/** Control characters (also GS and line breaks), line and paragraph separators and direction marks: no reader may drop them, no note may hold them raw. */
const hidden = (ch: string): boolean => {
  const c = ch.charCodeAt(0);
  return (
    c < 0x20 ||
    (c >= 0x7f && c <= 0x9f) ||
    c === 0x61c ||
    c === 0x200e ||
    c === 0x200f ||
    c === 0x2028 ||
    c === 0x2029 ||
    (c >= 0x202a && c <= 0x202e) ||
    (c >= 0x2066 && c <= 0x2069)
  );
};
/** Characters that are always escaped: the escape itself, brackets, "<", backtick, backslash. */
const ALWAYS = /[%[\]<`\\]/;
/** A colon is escaped where it would make an address that acts (`data:`, `obsidian:` …) or a Dataview field (`::`). */
const ACTION = /(?:^|[^a-z])(?:obsidian|javascript|vbscript|data|file)$/i;

const hex = (n: number, w: number) => n.toString(16).toUpperCase().padStart(w, "0");
const code = (ch: string) =>
  ch.charCodeAt(0) < 256 ? `%${hex(ch.charCodeAt(0), 2)}` : `%u${hex(ch.charCodeAt(0), 4)}`;

/** The content as one safe line of the note. */
export function escapeQr(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const colon = ch === ":" && (raw[i - 1] === ":" || raw[i + 1] === ":" || ACTION.test(raw.slice(0, i)));
    out += ALWAYS.test(ch) || hidden(ch) || colon ? code(ch) : ch;
  }
  return out;
}

/** Exactly the reverse of `escapeQr`; a `%` that is not one of its escapes stays as it is. */
export const unescapeQr = (line: string): string =>
  line.replace(/%(?:u([0-9A-F]{4})|([0-9A-F]{2}))/g, (m, u?: string, b?: string) => {
    const ch = String.fromCharCode(parseInt(u ?? b ?? "0", 16));
    return ch === ":" || ALWAYS.test(ch) || hidden(ch) ? ch : m;
  });
