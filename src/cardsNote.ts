// The cards note (issue #238, ADR 0012): one `## <Card>` section per loyalty card with `- Number: …`, `- Type: …` and
// optionally a photo as an embedded image (`![[card.jpg]]`). Pure text work, no Obsidian: reading, and the one edit the
// card dialog makes (save or remove one card). The plugin changes only the card section it is asked about, and in it only
// the three lines it owns; every other line of the note, also other lines in a card section, stays byte for byte.
// A card number is an identifier shown at the till, not a secret; PIN and password lines are never read, written or shown.
// Labels are read in both languages and written in the language of the note. Tested in tests/cardsNote.test.ts.
import type { NoteLang } from "./noteFormat";
import { unescapeLead } from "./lineEscape";
import { defuse } from "./recipeNote";

export type CardType = "ean13" | "ean8" | "code128" | "app";

export interface Card {
  name: string;
  number: string;
  /** "" = not given or not known: the card shows the number as text only. */
  type: CardType | "";
  /** Link target of the embedded photo (an image in the vault); "" = none. */
  photo: string;
}

export const CARD_TYPES: readonly CardType[] = ["ean13", "ean8", "code128", "app"];

/** How a type is written in the note (the same in both languages, except "app"). */
export const cardTypeLabel = (t: CardType, lang: NoteLang): string =>
  t === "ean13" ? "EAN-13" : t === "ean8" ? "EAN-8" : t === "code128" ? "Code 128" : lang === "de" ? "App" : "app";

const LABELS = { de: { number: "Nummer", type: "Typ" }, en: { number: "Number", type: "Type" } } as const;

const NUMBER_LINE = /^\s*[-*]\s+(?:Number|Nummer)\s*:\s*(.*?)\s*$/i;
const TYPE_LINE = /^\s*[-*]\s+(?:Type|Typ)\s*:\s*(.*?)\s*$/i;
const EMBED_LINE = /^\s*!\[\[([^\]\r\n]*)\]\]\s*$/;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i;
const HEADING = /^(#{1,2})[ \t]+(.*?)[ \t]*$/;

export const MAX_NAME = 80;
export const MAX_NUMBER = 64;

/** The type a text names ("EAN-13", "ean13", "Code 128", "App"); "" if it names none. */
export function parseCardType(text: string): CardType | "" {
  const t = text.toLowerCase().replace(/[\s_-]+/g, "");
  return t === "ean13" ? "ean13" : t === "ean8" ? "ean8" : t === "code128" ? "code128" : t === "app" ? "app" : "";
}

/**
 * The target of an image link, or "" if it is not an image in the vault: only a path with an image extension. No web
 * address, no way out of the vault (`..`, a leading slash), no brackets or control characters, and never a note.
 * A size (`|300`) or anchor (`#x`) after the target is dropped.
 */
export function imageTarget(raw: string): string {
  const t = raw.split("|")[0].split("#")[0].trim();
  const odd = [...t].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 || "[]\\:".includes(c));
  if (!t || odd || t.includes("..") || t.includes("://") || t.startsWith("/")) return "";
  return IMAGE_EXT.test(t) ? t : "";
}

const body = (raw: string) => raw.replace(/\r?\n$/, "");
const endOf = (raw: string) => (raw.endsWith("\r\n") ? "\r\n" : raw.endsWith("\n") ? "\n" : "");
const rawLines = (text: string): string[] => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

interface Sec {
  /** Index of the heading line and of the line after the section. */
  start: number;
  end: number;
  name: string;
}

/** The `## ` sections; a `#` or `##` heading ends one; lines in a code fence are no headings. */
function sectionsOf(lines: string[]): Sec[] {
  const out: Sec[] = [];
  let fence = "";
  let open: Sec | null = null;
  lines.forEach((raw, i) => {
    const line = body(raw);
    const f = /^\s*(```|~~~)/.exec(line)?.[1];
    if (f) fence = fence === f ? "" : fence || f;
    const h = fence || f ? null : HEADING.exec(line);
    if (!h) return;
    if (open) open.end = i;
    open = h[1] === "##" ? { start: i, end: lines.length, name: unescapeLead(h[2]) } : null;
    if (open) out.push(open);
  });
  return out;
}

interface Found {
  number?: number;
  type?: number;
  photo?: number;
}

/** The lines of a section the plugin owns (the first of each kind). */
function ownLines(lines: string[], s: Sec): Found {
  const f: Found = {};
  for (let i = s.start + 1; i < s.end; i++) {
    const l = body(lines[i]);
    if (f.number === undefined && NUMBER_LINE.test(l)) f.number = i;
    else if (f.type === undefined && TYPE_LINE.test(l)) f.type = i;
    else if (f.photo === undefined && imageTarget(EMBED_LINE.exec(l)?.[1] ?? "")) f.photo = i;
  }
  return f;
}

function cardOf(lines: string[], s: Sec): Card {
  const f = ownLines(lines, s);
  const at = (i: number | undefined, re: RegExp) => (i === undefined ? "" : (re.exec(body(lines[i]))?.[1] ?? ""));
  return {
    name: s.name,
    number: unescapeLead(at(f.number, NUMBER_LINE)),
    type: parseCardType(at(f.type, TYPE_LINE)),
    photo: imageTarget(at(f.photo, EMBED_LINE)),
  };
}

/** The cards of a note, in note order. A section with a name is a card, also without a number or photo. */
export function readCards(text: string): Card[] {
  const lines = rawLines(text.replace(/^\uFEFF/, ""));
  return sectionsOf(lines)
    .filter((s) => s.name)
    .map((s) => cardOf(lines, s));
}

export const sameCard = (a: Card, b: Card): boolean =>
  a.name === b.name && a.number === b.number && a.type === b.type && a.photo === b.photo;

/** A card as it is written: one line each, user text defused (`defuse`), the photo only if it is an image link. */
export function cleanCard(c: Card): Card {
  return {
    name: defuse(c.name).slice(0, MAX_NAME).trim(),
    number: defuse(c.number).slice(0, MAX_NUMBER).trim(),
    type: c.type,
    photo: imageTarget(c.photo),
  };
}

export type CardEdit =
  /** `before`: the card as the dialog opened with it (none for a new card); if the note has another by then, nothing is written. */
  { kind: "save"; card: Card; before?: Card } | { kind: "remove"; name: string; before?: Card };

/** "ok": written (or nothing to change); "conflict": the card is not as the dialog saw it; "exists": the name is taken; "invalid": no name. */
export type CardResult = "ok" | "conflict" | "exists" | "invalid";

const lineFor = (key: "number" | "type", value: string, lang: NoteLang, eol: string) =>
  `- ${LABELS[lang][key]}: ${value}${eol}`;

/** The new lines of a card: number, type, photo (only those with a value). */
function ownText(c: Card, lang: NoteLang, eol: string): Record<keyof Found, string | null> {
  return {
    number: c.number ? lineFor("number", c.number, lang, eol) : null,
    type: c.type ? lineFor("type", cardTypeLabel(c.type, lang), lang, eol) : null,
    photo: c.photo ? `![[${c.photo}]]${eol}` : null,
  };
}

const dominantEol = (lines: string[]) =>
  lines.filter((l) => l.endsWith("\r\n")).length * 2 > lines.filter((l) => l.endsWith("\n")).length ? "\r\n" : "\n";

function appendCard(lines: string[], c: Card, lang: NoteLang, title: string, eol: string): string[] {
  const out = [...lines];
  if (!out.length) out.push(`# ${title}${eol}`);
  const last = out[out.length - 1];
  if (!endOf(last)) out[out.length - 1] = last + eol;
  if (body(out[out.length - 1]).trim()) out.push(eol);
  const t = ownText(c, lang, eol);
  out.push(`## ${c.name}${eol}`, ...[t.number, t.type, t.photo].filter((x): x is string => x !== null));
  return out;
}

/** Rewrites the owned lines of an existing section; a line whose value did not change keeps its own text. */
function changeCard(lines: string[], s: Sec, was: Card, now: Card, lang: NoteLang, eol: string): string[] {
  const out = [...lines];
  const found = ownLines(lines, s);
  const fresh = ownText(now, lang, eol);
  const keep: Record<keyof Found, boolean> = {
    number: was.number === now.number,
    type: was.type === now.type,
    photo: was.photo === now.photo,
  };
  const missing: string[] = [];
  for (const k of ["number", "type", "photo"] as const) {
    const i = found[k];
    if (i === undefined) {
      if (fresh[k] !== null) missing.push(fresh[k]);
    } else if (!keep[k] && fresh[k] !== null) out[i] = fresh[k].replace(/\r?\n$/, "") + endOf(lines[i]);
  }
  if (now.name !== was.name) out[s.start] = `## ${now.name}${endOf(lines[s.start]) || eol}`;
  const at = Math.max(s.start, ...Object.values(found).filter((i): i is number => i !== undefined));
  const dropped = new Set(
    (["number", "type", "photo"] as const).flatMap((k) =>
      found[k] !== undefined && fresh[k] === null && !keep[k] ? [found[k]] : [],
    ),
  );
  const result: string[] = [];
  out.forEach((l, i) => {
    if (!dropped.has(i)) result.push(l);
    if (i === at) {
      // The line before the insert point may lack its ending (end of the note).
      if (missing.length && !endOf(result[result.length - 1])) result[result.length - 1] += eol;
      result.push(...missing);
    }
  });
  return result;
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
  const lines = rawLines(text);
  const secs = sectionsOf(lines);
  const eol = dominantEol(lines);
  const target = edit.kind === "save" ? (edit.before?.name ?? edit.card.name) : edit.name;
  const sec = secs.find((s) => sameName(s.name, target));
  const same = (r: CardResult) => ({ text, result: r });
  const current = sec ? cardOf(lines, sec) : undefined;
  if (edit.kind === "remove") {
    if (!sec || !current) return same("ok");
    if (edit.before && !sameCard(edit.before, current)) return same("conflict");
    return { text: [...lines.slice(0, sec.start), ...lines.slice(sec.end)].join(""), result: "ok" };
  }
  const card = cleanCard(edit.card);
  if (!card.name) return same("invalid");
  const clash = secs.some((s) => s !== sec && sameName(s.name, card.name));
  if (clash) return same("exists");
  if (!edit.before) {
    return sec ? same("exists") : { text: appendCard(lines, card, lang, title, eol).join(""), result: "ok" };
  }
  if (!sec || !current || !sameCard(edit.before, current)) return same("conflict");
  return { text: changeCard(lines, sec, current, card, lang, eol).join(""), result: "ok" };
}
