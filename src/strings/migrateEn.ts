// English strings of the switch to prices per chain (#327, ADR 0012 D15); added to src/strings/en.ts by src/i18n.ts.
import type { migrateDe } from "./migrateDe";

export const migrateEn: Record<keyof typeof migrateDe, string> = {
  migrateBanner:
    "Prices now come per chain, not per store. Your stores and prices notes need to be switched over once for that.",
  migrateButton: "Switch to prices per chain",
  migrateTitle: "Switch to prices per chain",
  migrateIntro:
    "This is what changes. Nothing is merged or deleted without being listed here; the old notes go to the trash only after the new note is written and read back.",
  migrateStopsHead: "Stores that go into the stops table",
  migrateStop: "{name} ({chain}, {id}, use: {use})",
  migrateStopNoId: "{name} ({chain}, no market number, use: {use})",
  migrateStopsKept: "Already in the table, no second row: {names}",
  migrateSectionsHead: "Sections in the Stores note",
  migrateSectionGone: "“{name}” goes: only chain, market, region and prices lines were in it.",
  migrateSectionKept: "“{name}” stays with its other lines; the chain, market, region and prices lines go.",
  migrateUnconverted: "Left as it is, no chain is named: {names}",
  migrateNotesHead: "Prices notes",
  migrateMerge: "{chain}: {sources} become {target}.",
  migrateInPlace: "{chain}: {target} is rewritten in place and not trashed.",
  migrateTrash: "To the trash once {target} is written: {paths}",
  migrateRetry: "Still in the folder from an earlier switch, trashed again: {paths}",
  migrateDamaged:
    "{path} is damaged ({problem}): {n} prices are rescued, the offers and remembered misses of this note are not.",
  migrateDropped: "{chain}: {n} rows no longer fit into the note (more than {max}); the oldest prices go.",
  migrateBlocked:
    "{chain}: {path} is not a Better Cooking note and stays as it is. Please rename or move it and switch again.",
  migrateUnassigned: "Cannot be assigned to a chain, left as it is: {paths}",
  migrateConflictsHead: "Conflicting product choices",
  migrateConflict: "{item} · {product} at {chain}: {says}. The later row wins.",
  migrateKeptHead: "Stays as it is",
  migrateReadAsChain:
    "{prices} prices in the price book and {choices} product choices name a store of a chain. They stay as they are and count for the chain.",
  migrateGo: "Switch now",
  migrateCancel: "Cancel",
  migrateRunning: "Switching …",
  migrateDone: "Switched: {stops} stores, {merged} prices notes written, {trashed} old notes in the trash.",
  migrateDoneLeft: "Still in the folder (they block nothing): {paths}",
  migrateDoneFailed: "Not switched, the old notes are unchanged: {chains}",
  migrateDoneStores: "The Stores note could not be changed.",
  migrateProblemFormat: "no readable header",
  migrateProblemForeign: "not a note of the plugin",
  migrateProblemHeader: "header lines not readable",
  migrateProblemSections: "sections missing or doubled",
  migrateProblemTable: "table not readable",
  migrateProblemRow: "a row is not readable",
  migrateProblemIds: "doubled ids",
  migrateProblemCounts: "row count does not match",
  migrateProblemWeek: "an offer outside the week",
  migrateProblemSize: "too many rows",
  migratePlanFailed: "The switch could not be checked.",
};
