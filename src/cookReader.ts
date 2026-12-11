// "What can I cook?" (#264): the reader behind "Read with my AI", wired by src/viewProps.ts. The language handed on is the
// language of the notes (like the ideas next to it), not the interface language: the recipes are matched in the language
// they are written in. Pure apart from the plugin it is given, so a test can pin the parameter.
import type { NoteLang } from "./noteFormat";
import type { CookRead } from "./ui/cookAiRead";

/** What the reader needs of the plugin. */
export interface CookReaderHost {
  aiAvailable(): boolean;
  noteFormat(): { lang: NoteLang };
  readHave(text: string, lang: NoteLang, aiId: string | undefined): ReturnType<CookRead>;
}

/** The reader of the page, or undefined without an own AI (then there is no button). */
export function cookReader(p: CookReaderHost): CookRead | undefined {
  return p.aiAvailable() ? (text, aiId) => p.readHave(text, p.noteFormat().lang, aiId) : undefined;
}
