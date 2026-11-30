// English strings of the improvement proposals (ADR 0007, src/improve.ts), merged into the dictionary of src/strings/en.ts.
import type { improveDe } from "./improveDe";

export const improveEn: Record<keyof typeof improveDe, string> = {
  refetchPartState: "Import state",
  refetchPartTimeline: "Timeline graphic (missing in the note)",
  improveWaiting: "An improved version is here. It is applied on the device that started the import.",
  improveStale: "The improvement is no longer running. The first version stays.",
  improveDiscardedElsewhere: "The improvement was discarded on another device. The first version stays.",
  improveDiscardedNotice: "Improvement of “{title}” discarded on another device. The first version stays.",
  improveClaimedTitle: "Improvement not merged",
  improveClaimedHint:
    "A recipe carries the job ID of this improvement but is not waiting for it. It is not merged and not saved as a new recipe. You can discard it.",
  improveInvalidTitle: "Invalid proposal",
  improveInvalidHint: "The file name and the job ID differ or the ID is invalid. The file was not applied.",
  importStateOpen: "still open",
  firstVersionSaved: "First version of “{title}” saved. {processor} will improve it in a few minutes.",
  firstVersionNoJob:
    "First version of “{title}” saved. {processor} could not be asked to improve it: {why} The recipe stays as it is.",
  procRunAlways:
    "If the plugin reads a recipe from the post, {processor} improves it afterwards (a run that can use up quota or cost money). If the recipe is on a linked recipe website, that page is saved without a run. If the post cannot be read, it goes to {processor}.",
  translateFirstVersion:
    "This recipe is being improved right now. The translation shows the first version and does not change with the improvement.",
  improveUnsure:
    "It is unclear whether {processor} got the job: {why} The recipe says “open”. If nothing comes, you can try again after the waiting time.",
  improveCrashed: "Obsidian was closed in between.",
  improveRetryAsk: "{processor} was not asked to improve it.",
  improveRetryFailed: "The new attempt failed.",
  improveRetryChanged: "The note was changed meanwhile, so nothing was started again.",
  viaThen: ", then {processor}",
  improveNotStarted: "The improvement was not started: {why}",
  improvingBadge: "Being improved",
  improvingLine: "{processor} is improving this recipe right now. You can already use and edit it.",
  improveBanner: "Improved version ready",
  improveView: "Review",
  improveOtherId: "An improved version of this recipe is ready. The note carries another job ID.",
  improveOtherIdWaiting:
    "An improved version of this recipe has arrived. It still waits to see whether the note gets its job ID back (sync).",
  improveTitle: "Improved version",
  improveIntro:
    "Status, rating, attempts, your own notes and your own sections stay as they are. With “Not now” the proposal is kept.",
  improveApply: "Apply",
  improveApplying: "Applying …",
  improved: "Improved: {title}",
  refetchUndone: "Change undone.",
  improvedUndone: "Improvement undone.",
  improvedUndoStale: "The note changed in the meantime, so nothing was undone.",
  improveFailedNotice: "Improvement failed: {why}. The first version stays.",
  improveFailedNoReason: "no reason given",
  improveGone: "The improved version or the recipe no longer exists.",
  improveChangedMeanwhile: "The note changed in the meantime. The changes are worked out again.",
  improveApplyFailed: "Applying failed: {error}",
  improveOrphansHeading: "Improvements without an assigned recipe",
  improveOrphanTitle: "Recipe not found",
  improveOrphanHint: "The collection has no recipe for this improved version any more.",
  improveOrphanSave: "Save as a new recipe",
  improveOrphanDiscard: "Discard",
  improveOrphanSaved: "Saved: {title}",
  improveOrphanDiscarded: "Improvement discarded.",
  improveSyncingTitle: "Waiting for {since}, at most until {until}",
  improveSyncingHint:
    "The note for this improved version has not arrived here yet, probably because another device has not synced. Discarding removes the proposal on all devices, including the one that expects it.",
  improveDivergedTitle: "Improvement for “{title}”",
  improveDivergedHint:
    "The note carries another job ID, probably because a sync overwrote the change. You can look at the improvement and apply it. Discarding removes the proposal on all devices.",
  improveSyncingTitleLong: "Waiting for {since}",
  improveSyncingHintHere:
    "This device started the improvement, but the note does not carry the job ID yet. Probably a sync overwrote the change or it has not arrived yet. Discarding removes the proposal on all devices.",
  improveDivergedHintNoJob:
    "The note carries no job ID any more, probably because a sync overwrote the change. You can look at the improvement and apply it. Discarding removes the proposal on all devices.",
  improveFailedCardTitle: "Failed improvement",
  improveFailedCardHint:
    "The processor reports that the improvement failed. It is not applied and not saved as a new recipe. You can discard it.",
  improveGoneCardHint: "The recipe for this improvement is gone. It is not saved as a new recipe. You can discard it.",
  improveApplyLook: "View and apply",
  improveApplyChanged: "The note was changed meanwhile, so nothing was applied. The card is checked again.",
  waitMinutes: "{n} min",
  waitHours: "{h} h {m} min",
  improveFailedLine: "Improvement by {processor} not started: {why}",
  improveNowMenu: "Improve with {processor}",
  improveAskText:
    "This note has no link. The recipe text goes to {processor}, and the improvement arrives later as a proposal.",
  improveAskGithub: "The text is then visible in the Actions run of your repository.",
  retryProposalWaiting: "An improvement for this recipe is already here. Look at it before you try again.",
  improveNowRead: "Claude or GitHub has already read this recipe.",
  improveNowSent: "{processor} is improving “{title}”, this takes a few minutes.",
  improveNowSentGithub: "{processor} is improving “{title}”. The result arrives after the next Git sync.",
  improveNoSave: "This proposal is not saved as a new recipe.",
  improveSyncingOpen: "Open recipe “{title}”",
  noImprovementArrived: "No improvement arrived. Does your processor follow the 0.9 contract? The first version stays.",
  github422Improve:
    "The workflow does not know the input “verbessern” or “hinweis”. Update your workflow to the 0.9 contract.",
};
