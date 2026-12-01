// What the explanation "How video reading works" says (ADR 0011, requirement of stage 1): sections of a heading and
// short texts, as keys. The list is the checklist of the ADR; tests/videoHelp.test.ts checks that every key has a text
// in both languages. Pure, shown by src/ui/videoHelp.tsx.
import type { Key } from "./i18n";

export interface HelpSection {
  heading: Key;
  /** Paragraphs. */
  text?: Key;
  /** A list of short items. */
  items?: Key[];
}

export const VIDEO_HELP: readonly HelpSection[] = [
  { heading: "videoHelpDoesH", text: "videoHelpDoes" },
  { heading: "videoHelpNeedH", items: ["videoHelpNeed1", "videoHelpNeed2", "videoHelpNeed3", "videoHelpNeed4"] },
  { heading: "videoHelpCostH", text: "videoHelpCost" },
  { heading: "videoHelpDataH", text: "videoHelpData" },
  {
    heading: "videoHelpMissingH",
    items: ["videoHelpMissing1", "videoHelpMissing2", "videoHelpMissing3", "videoHelpMissing4", "videoHelpMissing5"],
  },
  { heading: "videoHelpWhereH", text: "videoHelpWhere" },
  { heading: "videoHelpConfirmH", text: "videoHelpConfirm" },
];
