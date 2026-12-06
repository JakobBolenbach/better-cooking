// The cards note (issue #238, ADR 0012): one `## <Card>` section per loyalty card with `- Number: …`, `- Type: …` and
// optionally a photo as an embedded image (`![[card.jpg]]`). Pure text work, no Obsidian: reading, and the one edit the
// card dialog makes (save or delete one card). A section runs from its heading to the next heading of any level. The plugin
// changes only the section it is asked about, and in a saved card only the lines whose value the user changed; every other line
// of the note stays byte for byte. Deleting takes the whole section, also lines the user wrote in it, and only if the section
// still has the text the dialog saw (compare and set). A card number is an identifier shown at the till, not a secret; PIN and
// password lines are never read, written or shown. Labels are read in both languages and written in the language of the note.
// Tested in tests/cardsNote.test.ts.
import { withEndings } from "./lineEndings";
import { cutText, unescapeLead } from "./lineEscape";
import type { NoteLang } from "./noteFormat";
import { fenced, linesOf, sectionId, sectionsOf } from "./noteSections";
import { escapeQr, unescapeQr } from "./qrNumber";
import { defuse } from "./recipeNote";

export type CardType = "ean13" | "ean8" | "code128" | "qr" | "app";

export interface Card {
  name: string;
  number: string;
  /** "" = not given or not known: the card shows the number as text only. */
  type: CardType | "";
  /** Link target of the embedded photo (an image in the vault); "" = none. */
  photo: string;
}

/** A card as the note has it: with where it stands and its whole text, for compare and set. */
export interface CardEntry extends Card {
  /** Number of the `##` section in the note (from 0), so two cards with one name stay apart. */
  index: number;
  /** A fingerprint of the text of the section (heading included, without empty lines at its end) for compare and set; the text itself is not kept, it may hold lines the plugin never reads. */
  sig: string;
  /** Lines in the section that are not the plugin's own (number, type, photo) and not empty: text of the user's. */
  extra: number;
}

export const CARD_TYPES: readonly CardType[] = ["ean13", "ean8", "code128", "qr", "app"];

/** How a type is written in the note (the same in both languages, except "app"). */
export const cardTypeLabel = (t: CardType, lang: NoteLang): string =>
  t === "ean13"
    ? "EAN-13"
    : t === "ean8"
      ? "EAN-8"
      : t === "code128"
        ? "Code 128"
        : t === "qr"
          ? "QR"
          : lang === "de"
            ? "App"
            : "app";

const LABELS = { de: { number: "Nummer", type: "Typ" }, en: { number: "Number", type: "Type" } } as const;

const NUMBER_LINE = /^\s*[-*]\s+(?:Number|Nummer)\s*:\s*(.*?)\s*$/i;
const TYPE_LINE = /^\s*[-*]\s+(?:Type|Typ)\s*:\s*(.*?)\s*$/i;
const EMBED_LINE = /^\s*!\[\[([^\]]*)\]\]\s*$/;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i;

export const MAX_NAME = 80;
export const MAX_NUMBER = 64;
/** The content of a QR code may be long (a read code holds up to this many characters, ADR 0017 choice 6); every other number stays short. */
export const MAX_QR_NUMBER = 2000;
/** The longest number a card of this type may have. */
export const maxNumber = (type: CardType | ""): number => (type === "qr" ? MAX_QR_NUMBER : MAX_NUMBER);

/** The type a text names ("EAN-13", "ean13", "Code 128", "App"); "" if it names none. */
export function parseCardType(text: string): CardType | "" {
  const t = text.toLowerCase().replace(/[\s_-]+/g, "");
  if (t === "qrcode") return "qr";
  return t === "ean13"
    ? "ean13"
    : t === "ean8"
      ? "ean8"
      : t === "code128"
        ? "code128"
        : t === "qr" || t === "app"
          ? t
          : "";
}

/**
 * The target of an image link, or "" if it is not an image in the vault: only a path with an image extension. No web
 * address, no way out of the vault (`..`, a leading slash), no brackets, colon or control characters, and never a note.
 * A size (`|300`) or anchor (`#x`) after the target is dropped.
 */
export function imageTarget(raw: string): string {
  const t = raw.split("|")[0].split("#")[0].trim();
  const odd = [...t].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 || "[]\\:".includes(c));
  if (!t || odd || t.includes("..") || t.includes("://") || t.startsWith("/")) return "";
  return IMAGE_EXT.test(t) ? t : "";
}

/** Two names are one name when they fold to the same text (case, accents, punctuation), like every name of the shared notes. */
const sameName = (a: string, b: string) => sectionId(a) === sectionId(b);
const BOM = "\uFEFF";
/** The lines of a note (without a byte order mark at its start). */
const lineList = (text: string): string[] => linesOf(text.startsWith(BOM) ? text.slice(1) : text);

interface Sec {
  /** Index of the heading line and of the line after the section. */
  start: number;
  end: number;
  name: string;
  /** Number among the `##` sections. */
  index: number;
}

const ANY_HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/;

/**
 * The `## ` sections, read with the one reader of src/noteSections.ts (code fences, CRLF). A card's section ends at the next heading of
 * any level, not only at the next `##`, so text under a following `#` or `###` heading never counts as the card's own.
 */
function cardSections(lines: string[]): Sec[] {
  const skip = codeLines(lines);
  const heads = lines.map((l, i) => (!skip[i] && ANY_HEADING.test(l) ? i : -1)).filter((i) => i >= 0);
  return sectionsOf(lines, skip).map((sp, index) => ({
    start: sp.start,
    end: heads.find((h) => h > sp.start) ?? lines.length,
    name: unescapeLead(sp.name),
    index,
  }));
}

interface Found {
  number?: number;
  type?: number;
  photo?: number;
}

const fencedMemo = new WeakMap<string[], boolean[]>();
/** Which lines are code (a line array is read once). */
function codeLines(lines: string[]): boolean[] {
  let skip = fencedMemo.get(lines);
  if (!skip) fencedMemo.set(lines, (skip = fenced(lines)));
  return skip;
}

/** The lines of a section the plugin owns (the first of each kind); a line inside a code fence is nobody's. */
function ownLines(lines: string[], s: Sec): Found {
  const f: Found = {};
  const code = codeLines(lines);
  for (let i = s.start + 1; i < s.end; i++) {
    if (code[i]) continue;
    if (f.number === undefined && NUMBER_LINE.test(lines[i])) f.number = i;
    else if (f.type === undefined && TYPE_LINE.test(lines[i])) f.type = i;
    else if (f.photo === undefined && imageTarget(EMBED_LINE.exec(lines[i])?.[1] ?? "")) f.photo = i;
  }
  return f;
}

/** A 53-bit fingerprint of a text (cyrb53), as a string. */
function fingerprintOf(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${text.length}-${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}`;
}

/** The fingerprint of a section's text without empty lines at its end. */
function sigOf(lines: string[], s: Sec): string {
  let end = s.end;
  while (end > s.start + 1 && !lines[end - 1].trim()) end--;
  return fingerprintOf(lines.slice(s.start, end).join("\n"));
}

/** The number as written in the note: a QR content is kept by `escapeQr`, every other number by the usual start escape. */
const numberOf = (line: string, type: CardType | ""): string => (type === "qr" ? unescapeQr(line) : unescapeLead(line));

function entryOf(lines: string[], s: Sec): CardEntry {
  const f = ownLines(lines, s);
  const at = (i: number | undefined, re: RegExp) => (i === undefined ? "" : (re.exec(lines[i])?.[1] ?? ""));
  const own = new Set(Object.values(f));
  let extra = 0;
  for (let i = s.start + 1; i < s.end; i++) if (lines[i].trim() && !own.has(i)) extra++;
  return {
    name: s.name,
    number: numberOf(at(f.number, NUMBER_LINE), parseCardType(at(f.type, TYPE_LINE))),
    type: parseCardType(at(f.type, TYPE_LINE)),
    photo: imageTarget(at(f.photo, EMBED_LINE)),
    index: s.index,
    sig: sigOf(lines, s),
    extra,
  };
}

/** The cards of a note, in note order. A section with a name is a card, also without a number or photo. */
export function readCards(text: string): CardEntry[] {
  const lines = lineList(text);
  return cardSections(lines)
    .filter((s) => s.name)
    .map((s) => entryOf(lines, s));
}

/** How many cards the note has: the same sections `readCards` reads (a `## Name` section is a card, also without lines of its own). A note with none is no cards note. */
export function countCards(text: string): number {
  return cardSections(lineList(text)).filter((s) => s.name).length;
}

export type CardEdit =
  /** `before`: the card as the dialog opened with it (none for a new card); if the note has another by then, nothing is written. */
  | { kind: "save"; card: Card; before?: CardEntry }
  /** Deletes the whole section; `before` is the section as the dialog showed it. */
  | { kind: "remove"; before: CardEntry };

/**
 * "ok": written (or nothing to change); "conflict": the card is not as the dialog saw it; "exists": the name is taken;
 * "invalid": no name.
 */
export type CardResult = "ok" | "conflict" | "exists" | "invalid";

const lineFor = (key: "number" | "type", value: string, lang: NoteLang) => `- ${LABELS[lang][key]}: ${value}`;

/** The new lines of a card: number, type, photo (only those with a value). */
function ownText(c: Card, lang: NoteLang): Record<keyof Found, string | null> {
  return {
    number: c.number ? lineFor("number", c.number, lang) : null,
    type: c.type ? lineFor("type", cardTypeLabel(c.type, lang), lang) : null,
    photo: c.photo ? `![[${c.photo}]]` : null,
  };
}

const cleanName = (s: string) => cutText(defuse(s), MAX_NAME).trim();
const cleanNumber = (s: string, type: CardType | "") =>
  type === "qr" ? escapeQr(cutText(s, MAX_QR_NUMBER).trim()) : cutText(defuse(s), MAX_NUMBER).trim();

/** A QR content and any other number are kept differently, so a change between the two rewrites the number line. */
const sameKind = (a: CardType | "", b: CardType | "") => (a === "qr") === (b === "qr");

/** Only the fields the user changed are cleaned (defused, cut, a photo only as an image link); the others stay as they are. */
function cleanChanged(c: Card, was?: Card): Card {
  return {
    name: was && c.name === was.name ? c.name : cleanName(c.name),
    number: was && c.number === was.number && sameKind(c.type, was.type) ? c.number : cleanNumber(c.number, c.type),
    type: c.type,
    photo: was && c.photo === was.photo ? c.photo : imageTarget(c.photo),
  };
}

function appendCard(lines: string[], c: Card, lang: NoteLang, title: string): string[] {
  const out = lines.length === 1 && lines[0] === "" ? [`# ${title}`, ""] : [...lines];
  if (out[out.length - 1] === "") out.pop();
  if (out.length && out[out.length - 1].trim()) out.push("");
  const t = ownText(c, lang);
  out.push(`## ${c.name}`, ...[t.number, t.type, t.photo].filter((x): x is string => x !== null), "");
  return out;
}

/** Rewrites the changed lines of a section; a line whose value the user did not change keeps its own text. */
function changeCard(
  lines: string[],
  s: Sec,
  was: CardEntry,
  now: Card,
  lang: NoteLang,
  numberChanged: boolean,
): string[] {
  const found = ownLines(lines, s);
  const fresh = ownText(now, lang);
  const changed = {
    number: numberChanged,
    type: was.type !== now.type,
    photo: was.photo !== now.photo,
  };
  const out = [...lines];
  const dropped = new Set<number>();
  const missing: string[] = [];
  for (const k of ["number", "type", "photo"] as const) {
    const i = found[k];
    const text = fresh[k];
    if (i === undefined) {
      if (changed[k] && text !== null) missing.push(text);
    } else if (changed[k]) {
      if (text === null) dropped.add(i);
      else out[i] = text;
    }
  }
  if (now.name !== was.name) out[s.start] = `## ${now.name}`;
  const own = [found.number, found.type, found.photo].filter((x): x is number => x !== undefined);
  const at = Math.max(s.start, ...own);
  const result: string[] = [];
  out.forEach((l, i) => {
    if (!dropped.has(i)) result.push(l);
    if (i === at) result.push(...missing);
  });
  return result;
}

/** The section the dialog's card stands for: the same place and name, else the one with the same name and text. */
function locate(lines: string[], secs: Sec[], before: CardEntry): Sec | undefined {
  const byPlace = secs.find((s) => s.index === before.index && sameName(s.name, before.name));
  if (byPlace) return byPlace;
  return secs.find((s) => sameName(s.name, before.name) && sigOf(lines, s) === before.sig);
}

/**
 * Applies one edit of the card dialog to the text of the note and tells what happened (see `CardResult`). `title` is the
 * heading of a new note. Only the section of this card changes.
 */
export function applyCardEdit(
  text: string,
  edit: CardEdit,
  lang: NoteLang,
  title: string,
): { text: string; result: CardResult } {
  const bom = text.startsWith(BOM) ? BOM : "";
  const body = text.slice(bom.length);
  const lines = lineList(text);
  const secs = cardSections(lines);
  const done = (next: string[]) => ({ text: bom + withEndings(body, next.join("\n")), result: "ok" as const });
  const stop = (result: CardResult) => ({ text, result });
  const sec = edit.before ? locate(lines, secs, edit.before) : undefined;
  if (edit.before && sec && sigOf(lines, sec) !== edit.before.sig) return stop("conflict");
  if (edit.kind === "remove") {
    if (sec) return done([...lines.slice(0, sec.start), ...lines.slice(sec.end)]);
    return secs.some((s) => sameName(s.name, edit.before.name)) ? stop("conflict") : stop("ok");
  }
  if (edit.before && !sec) return stop("conflict");
  const card = cleanChanged(edit.card, edit.before);
  const renamed = !edit.before || card.name !== edit.before.name;
  if (!card.name.trim()) return stop("invalid");
  if (renamed && secs.some((s) => s !== sec && sameName(s.name, card.name))) return stop("exists");
  if (!edit.before) return done(appendCard(lines, card, lang, title));
  // decided on what the dialog gave, not on the cleaned (escaped) text: the stored "%5B" and a typed "[" both clean to "%5B"
  const numberChanged = edit.card.number !== edit.before.number || !sameKind(edit.card.type, edit.before.type);
  return done(changeCard(lines, sec!, edit.before, card, lang, numberChanged));
}
