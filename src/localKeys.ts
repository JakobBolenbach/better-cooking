// The keys the plugin uses in Obsidian's local storage (app.loadLocalStorage / saveLocalStorage): per vault and device,
// not synchronised, not in data.json. One list, so "this device used Better Cooking before" (src/installState.ts) and
// the modules that own a key cannot drift apart. Pure, no Obsidian.

export const LOCAL_KEYS = {
  resume: "better-cooking-cooking-resume",
  bubble: "better-cooking-timer-bubble",
  timers: "better-cooking-timers",
  volume: "better-cooking-timer-volume",
  device: "better-cooking-device",
  failedReported: "better-cooking-failed-reported",
  improveSeen: "better-cooking-improve-seen",
  improveArrived: "better-cooking-improve-arrived",
  /** Added with "what is new" (#196); not a sign of an older version, so not in `LEGACY_KEYS`. */
  whatsNewSeen: "better-cooking-whats-new-seen",
  /** Shopping list order (#233, #247): "aisle", "az" or "za"; unset, the old boolean (#233) and anything else read as "aisle". Added with that feature, so not in `LEGACY_KEYS`. */
  shoppingAisles: "better-cooking-shopping-aisles",
  /** "Fetch prices" (#238): the first-run notice (hosts, sizes, what is sent) was confirmed on this device. Not a sign of an older version. */
  fetchConfirmed: "better-cooking-fetch-confirmed",
  /** "Fetch prices" (#367): the version of the first-run notice (its list of hosts) that was confirmed on this device. A device that confirmed an older notice is asked again. Not a sign of an older version. */
  fetchHosts: "better-cooking-fetch-hosts",
  /** "Fetch prices" (#238): the switch "fetch automatically when I open the shopping plan" of this device (ADR 0012 "When"). Not a sign of an older version. */
  fetchAuto: "better-cooking-fetch-auto",
  /** "Fetch prices" (#337, ADR 0012 D9): the user ticked the separate box of the notice that allows asking Aldi Nord for reference prices on this device. Not a sign of an older version. */
  fetchReference: "better-cooking-fetch-reference",
  /** The answer of the last radius search per chain (#337, src/searchState.ts), for the plan's candidate rule (3). Not a sign of an older version. */
  searchState: "better-cooking-search-state",
  /** "Fetch prices" (#238): the day of the last automatic try per store id on this device. Not a sign of an older version. */
  fetchAutoTries: "better-cooking-fetch-auto-tries",
  /** "Fetch prices" (#238): the budget of the day for the big Lidl download per file on this device. */
  fetchLargeTries: "better-cooking-fetch-large-tries",
  /** "Fetch prices" (#676): the big files (Lidl's flyer) whose last transfer was left unfinished; the automatic fetch does not try them again. Not a sign of an older version. */
  fetchLargeHold: "better-cooking-fetch-large-hold",
  /** "Fetch prices" (#676): the first-run notice that was confirmed on this device had the paragraph about the Lidl flyer (its hosts and size). Not a sign of an older version. */
  fetchLargeConfirmed: "better-cooking-fetch-large-confirmed",
  /** "Fetch prices" (#238): the markets whose region was read from a chain's list, with the day, so a restart does not read the 4 MB list again. Not a sign of an older version. */
  regionConfirmed: "better-cooking-region-confirmed",
  /** The plan page (ADR 0016): the number of stores of the plan variant the user chose last, used next time if that variant exists. Not a sign of an older version. */
  planStores: "better-cooking-plan-stores",
  /** "Stores near me" (#330): the first-run notice of the store search (hosts, sizes, what is sent) was confirmed on this device. Not a sign of an older version. */
  nearConfirmed: "better-cooking-near-confirmed",
  /** "Stores near me" (#645): the ticks of REWE and EDEKA on this device, a JSON object of chain id to ticked (#661). Not a sign of an older version. */
  nearOwnChains: "better-cooking-near-own-chains",
  /** A new install the vault has not decided a layout for yet (ADR 0015 point 5, src/layoutState.ts): "1" until `Better Cooking/` exists or old notes were found. Not a sign of an older version. */
  newInstallLayout: "better-cooking-new-install-layout",
  /** The notice that offers the move command into `Better Cooking/` was shown on this device (ADR 0015, Engineer choice 6). Not a sign of an older version. */
  moveOffered: "better-cooking-move-offered",
  /** Several own AIs (ADR 0022 decision 2): the AI chosen last per kind of action on this device, one JSON object. The key of each profile is bound under `better-cooking-ai-key-host-<id>` (src/aiProfiles.ts). Not a sign of an older version. */
  aiChoice: "better-cooking-ai-choice",
} as const;

/** Keys that versions before 1.1 write. A value under one of them means the device was used before. */
export const LEGACY_KEYS: readonly string[] = [
  LOCAL_KEYS.resume,
  LOCAL_KEYS.bubble,
  LOCAL_KEYS.timers,
  LOCAL_KEYS.volume,
  LOCAL_KEYS.device,
  LOCAL_KEYS.failedReported,
  LOCAL_KEYS.improveSeen,
  LOCAL_KEYS.improveArrived,
];
