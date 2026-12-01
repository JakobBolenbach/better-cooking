// The `##` sections of a note the plugin shares with the user (Stores note, Cards note): which lines are code, where a section starts
// and ends, and the identity of a name. One reader, so every note reads headings the same way: CRLF endings, fences of three or more
// backticks or tildes (a fence closes only with the same character and at least as many), nothing inside code counts. Pure, no Obsidian.
// Tested in tests/noteSections.test.ts.

import { SECTION } from "./shopping";
import { foldName } from "./shopPrices";

/** The lines of a text with "\n" endings (a "\r" is not part of a line). */
export const linesOf = (text: string): string[] => text.replace(/\r\n/g, "\n").split("\n");

/** Lines inside a fenced code block (and the fences): nothing in them is read. */
export function fenced(lines: string[]): boolean[] {
  let fence = "";
  return lines.map((l) => {
    const m = /^\s*(`{3,}|~{3,})/.exec(l);
    if (fence) {
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length) fence = "";
      return true;
    }
    if (m) {
      fence = m[1];
      return true;
    }
    return false;
  });
}

export interface Span {
  /** The heading text, trimmed. */
  name: string;
  /** Heading line and the last line before the next heading. */
  start: number;
  end: number;
}

/** The level-2 sections outside code. */
export function sectionsOf(lines: string[], skip: boolean[]): Span[] {
  const heads = lines.map((l, i) => (!skip[i] && SECTION.test(l) ? i : -1)).filter((i) => i >= 0);
  return heads.map((start, n) => ({
    name: SECTION.exec(lines[start])![1],
    start,
    end: (heads[n + 1] ?? lines.length) - 1,
  }));
}

/** Last line of the section that starts at `start` (headings inside code do not end it). */
export function sectionEnd(lines: string[], start: number): number {
  const skip = fenced(lines);
  let i = start + 1;
  while (i < lines.length && (skip[i] || !SECTION.test(lines[i]))) i++;
  return i - 1;
}

/** The identity of a section name: folded (case, accents, punctuation); a name without letters or digits keeps its lower-case text. */
export const sectionId = (name: string): string => foldName(name) || name.trim().toLowerCase();
