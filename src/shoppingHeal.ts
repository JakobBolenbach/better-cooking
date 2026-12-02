// Lists written before a recipe title could keep its comma (#303) hold such a title as several sources
// ("Mehl · Teil1, Teil2"). Where the pieces, joined with ", ", are exactly the title of a recipe that is known, they are
// that recipe again. Nothing is guessed: a run of pieces that matches no known title stays as it is.

import { readItemLine, SEP, sourcesText } from "./shopping";

/** `recipes` with every run of pieces whose join with ", " is a title of `titles` made one source (the longest run wins). */
export function healSources(recipes: string[], titles: ReadonlySet<string>): string[] {
  if (recipes.length < 2 || titles.size === 0) return recipes;
  const out: string[] = [];
  for (let i = 0; i < recipes.length; i++) {
    let end = i;
    for (let j = recipes.length - 1; j > i; j--) {
      if (titles.has(recipes.slice(i, j + 1).join(", "))) {
        end = j;
        break;
      }
    }
    out.push(end > i ? recipes.slice(i, end + 1).join(", ") : recipes[i]);
    i = end;
  }
  return out;
}

/** The note with the sources of its lines healed (see `healSources`); every other line and the line endings stay. */
export function healList(text: string, titles: ReadonlySet<string>): string {
  if (titles.size === 0) return text;
  return text
    .split("\n")
    .map((line) => {
      const item = readItemLine(line);
      const at = line.lastIndexOf(SEP);
      if (!item || at < 0) return line;
      const healed = healSources(item.recipes, titles);
      if (healed.length === item.recipes.length) return line;
      const cr = line.endsWith("\r") ? "\r" : "";
      return `${line.slice(0, at)}${SEP}${sourcesText(healed)}${cr}`;
    })
    .join("\n");
}
