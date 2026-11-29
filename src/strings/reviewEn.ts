// English strings of the dialog for what a fresh reading changes (#176).
import type { reviewDe } from "./reviewDe";

export const reviewEn: Record<keyof typeof reviewDe, string> = {
  reviewSummaryBy: "{name} improved: {parts}.",
  reviewSummaryImprove: "The improved version changes: {parts}.",
  reviewSummaryRead: "Read again: {parts}.",
  reviewSummaryFeedback: "Read again with your hint: {parts}.",
  reviewOnlyState: "The text of the recipe does not change, only its import state.",
  reviewPartImage: "Cover image",
  reviewPartTimeline: "Timeline graphic",
  reviewBackup: "The current version is backed up, you can undo.",
  reviewUnknown:
    "For this recipe there is no way to tell what you edited yourself. So everything is selected. The current version is backed up, and “Undo” brings it back.",
  reviewMineKept: "Edited by you, stays: {parts}.",
  reviewChoose: "Choose parts",
  reviewChooseHint: "Only ticked parts are taken. Everything else in the recipe stays as it is.",
  reviewChooseLegend: "Parts to take",
  reviewMineTag: "edited by you",
  reviewMineKeptTag: "stays",
  reviewMineReplacedTag: "will be replaced",
  reviewLook: "Before and after",
  reviewBefore: "Before",
  reviewAfter: "After",
  reviewEmpty: "nothing",
  reviewNoneChosen: "Nothing is selected. Tick at least one part.",
  reviewLater: "Not now",
  reviewDiscard: "Discard improvement",
  reviewActive: "Active",
  reviewTotal: "Total",
};
