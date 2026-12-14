// What a "Fetch prices" run works on, read before the first request (issue #238, ADR 0012 "When", D9, D14), split out of src/fetchPricesService.ts:
// the chains in use, the wanted items, the user's product choices and the reference target, and the items the reference fetch asks for after the
// chains. An automatic try keeps only the chains the rules of src/fetchAuto.ts allow. Reads notes only, sends no request. Tested through
// tests/fetchPricesService.test.ts.

import { chainsWithOldNotes } from "./chainNotes";
import { chainTargets, foundRegionsOfText, searchesOfText } from "./chainUse";
import { closedEntry, largeStatesOf, targetsForRun } from "./fetchLarge";
import { autoChains, triesFrom } from "./fetchAuto";
import { keyChoices, keyerOf } from "./chainKeys";
import { headersOf } from "./fetchMerge";
import { wantedOf } from "./fetchPlan";
import type { FetchState, RunRequest } from "./fetchProgress";
import type { FetchHost } from "./fetchPricesService";
import { ledgerOver } from "./largeBudget";
import { visitedMarkets } from "./visitedMarkets";
import { referenceItems, referenceTarget } from "./fetchReference";
import { shopItemsFromList } from "./shopPlanItems";
import { parseProductChoices } from "./productChoices";

/** What the service tells the load besides the host: whether the reference box is ticked, whether the user's tap took over, and where to show a closed day. */
export interface LoadDeps {
  referenceAllowed: boolean;
  abandoned: () => boolean;
  show: (state: FetchState) => void;
}

/** The text of a chain's note as it is now (the reference step reads the notes the chains of the run just wrote). */
export async function freshNote(host: FetchHost, id: string): Promise<string> {
  return (await host.catalogs.readTexts())[id] ?? "";
}

/** The items still without a price in the plan, from the notes as the chains of this run left them. */
export async function referenceAfter(host: FetchHost, day: string): Promise<ReturnType<typeof wantedOf>> {
  const [storesText, shopping, texts] = await Promise.all([
    host.storesText(),
    host.shoppingText(),
    host.catalogs.readTexts(),
  ]);
  return referenceItems(shopping, storesText, texts, day, host.shopSettings?.(), host.searchRecord?.());
}

/**
 * What a run works on: the chains in use, the wanted items and the user's product choices (read as the chains'). An automatic try keeps only the
 * chains the rules of src/fetchAuto.ts allow; with none, or when the user's tap took over, there is nothing to run.
 */
export async function loadRun(host: FetchHost, request: RunRequest, day: string, d: LoadDeps) {
  const [storesText, shopping, texts, old] = await Promise.all([
    host.storesText(),
    host.shoppingText(),
    host.catalogs.readTexts(),
    host.catalogs.readOld(),
  ]);
  const searches = searchesOfText(host.searchRecord?.(), storesText);
  const migrate = chainsWithOldNotes(old, texts);
  // The chains of big downloads (Lidl) only on the user's own tap with the size shown (`request.large`), never in an automatic try.
  const largeTries = ledgerOver(host.largeTries, day).read();
  const all = chainTargets(
    storesText,
    headersOf(texts),
    day,
    request.force === true,
    searches,
    foundRegionsOfText(host.searchRecord?.(), storesText),
    visitedMarkets(shopping, storesText, {
      catalogs: texts,
      today: day,
      searchRecord: host.searchRecord?.(),
      settings: host.shopSettings?.(),
    }),
  );
  const states = request.large === undefined ? undefined : largeStatesOf(texts, largeTries, day);
  let targets = targetsForRun(all, request.large, states);
  // A tap that names a chain that is gone, current or closed for today (the note or the day changed since the button was drawn) runs nothing and makes no request; a closed day says so.
  if (request.large !== undefined && !targets.length) {
    const entry = states && closedEntry(all, request.large, states, largeTries, day);
    if (entry) d.show({ running: false, stores: [], entries: [entry] });
    return undefined;
  }
  const items = wantedOf(shopItemsFromList(shopping));
  const choices = keyChoices(parseProductChoices(storesText), keyerOf(storesText));
  // The reference target (ADR 0012 D9): Aldi Nord's regular prices for the items no chain of the plan prices, only when the setting is on and never in a run of the big download.
  const ref = request.large === undefined ? referenceTarget(d.referenceAllowed, targets) : undefined;
  // What the plan lacks before the run: it only decides whether the reference target takes part; the items it asks for are worked out after the chains (`referenceAfter`).
  const referenceWanted = ref
    ? referenceItems(shopping, storesText, texts, day, host.shopSettings?.(), host.searchRecord?.())
    : [];
  // With nothing lacking before the run the target still takes part in the user's own tap, so the summary ends with its line (`nothingToAsk`, no request); an automatic try keeps it out.
  if (ref && (referenceWanted.length || !request.auto)) targets = [...targets, ref];
  if (request.auto) {
    const tries = triesFrom(host.autoTries, day);
    const plain = targets.filter((t) => !t.reference);
    const kept = autoChains(plain, texts, items, day, tries, choices, migrate);
    const keptRef =
      ref && referenceWanted.length && targets.includes(ref)
        ? autoChains([ref], texts, referenceWanted, day, tries, choices, migrate, { regularOnly: true })
        : [];
    targets = [...kept, ...keptRef];
    if (!targets.length || d.abandoned()) return undefined;
  }
  return { targets, items, referenceWanted, choices, texts, migrate };
}
