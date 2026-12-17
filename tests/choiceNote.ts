// A Stores note text with product choices in its table, written as a user would by hand (the plugin has no writer for them any more, #673). English words and headings.
import type { ProductChoice } from "../src/productChoices";

const HEAD = "## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n";

/** The note with the choice added as a row of the table (the table is made when the note has none). */
export function withChoice(note: string, c: ProductChoice): string {
  const row = `| ${c.item} | ${c.store} | ${c.product} | ${c.choice} |\n`;
  const text = note.endsWith("\n") || note === "" ? note : `${note}\n`;
  return text.includes("## Product choices") ? text + row : `${text}\n${HEAD}${row}`;
}
