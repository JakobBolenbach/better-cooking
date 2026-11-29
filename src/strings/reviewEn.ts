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
  reviewBackup:
    "The current version is backed up, you can undo: right afterwards with “Undo”, later through the backup in the folder Vorversionen.",
  reviewUnknown:
    "For this recipe there is no way to tell what you edited yourself. So everything is selected. The current version is backed up. “Undo” brings it back right afterwards, later it works through the backup in the folder Vorversionen.",
  reviewMineKept: "Edited by you, stays: {parts}.",
  reviewChoose: "Choose parts",
  reviewChooseHint: "Of the parts listed here only the ticked ones are taken.",
  reviewChooseLegend: "Parts to take",
  reviewMineTag: "edited by you",
  reviewMineKeptTag: "stays",
  reviewKeptTag: "kept",
  reviewMineReplacedTag: "will be replaced",
  reviewLook: "Before and after: {part}",
  reviewAlways: "Always written: {parts}.",
  reviewPartState: "Import state",
  reviewStepItems: "The lines of ingredients under the steps change or are dropped.",
  improveCoverHint: "The cover image of the improvement is only taken if the recipe has none yet.",
  reviewBefore: "Before",
  reviewAfter: "After",
  reviewEmpty: "nothing",
  reviewNoneChosen: "Nothing is selected. Tick at least one part.",
  reviewLater: "Not now",
  reviewDiscard: "Discard improvement",
};
