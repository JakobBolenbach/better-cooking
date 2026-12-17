// What a "Fetch prices" run works on, read before the first request (issue #238, ADR 0012 "When", D9, D14), split out of src/fetchPricesService.ts:
// the chains in use, the wanted items, the user's product choices and the reference target, and the items the reference fetch asks for after the
// chains. An automatic try keeps only the chains the rules of src/fetchAuto.ts allow. Reads notes only, sends no request. Tested through
// tests/fetchPricesService.test.ts.

import { chainsWithOldNotes } from "./chainNotes";
import { chainTargets, foundRegionsOfText, searchesOfText, type ChainTarget } from "./chainUse";
import { autoChains, triesFrom } from "./fetchAuto";
import { keyChoices, keyerOf } from "./chainKeys";
import { headersOf } from "./fetchMerge";
import { holdOver } from "./largeBudget";
import { wantedOf } from "./fetchPlan";
import type { RunRequest } from "./fetchProgress";
import type { FetchHost } from "./fetchPricesService";
import { visitedOf } from "./fetchVisited";
import { referenceItems, referenceTarget } from "./fetchReference";
import { shopItemsFromList } from "./shopPlanItems";
import { parseProductChoices } from "./productChoices";

/** What the service tells the load besides the host: whether the reference box is ticked and whether the user's tap took over. */
export interface LoadDeps {
  referenceAllowed: boolean;
  abandoned: () => boolean;
  /** The notice this device confirmed had the paragraph about the big Lidl flyer (its hosts and size). */
  largeConfirmed: boolean;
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
  const all = chainTargets(
    storesText,
    headersOf(texts),
    day,
    request.force === true,
    searches,
    foundRegionsOfText(host.searchRecord?.(), storesText),
    visitedOf(host, request.visited, shopping, storesText, texts, day),
  );
  let targets: ChainTarget[] = all;
  const items = wantedOf(shopItemsFromList(shopping));
  const choices = keyChoices(parseProductChoices(storesText), keyerOf(storesText));
  // The reference target (ADR 0012 D9): Aldi Nord's regular prices for the items no chain of the plan prices, only when the setting is on.
  const ref = referenceTarget(d.referenceAllowed, targets);
  // What the plan lacks before the run: it only decides whether the reference target takes part; the items it asks for are worked out after the chains (`referenceAfter`).
  const referenceWanted = ref
    ? referenceItems(shopping, storesText, texts, day, host.shopSettings?.(), host.searchRecord?.())
    : [];
  // With nothing lacking before the run the target still takes part in the user's own tap, so the summary ends with its line (`nothingToAsk`, no request); an automatic try keeps it out.
  if (ref && (referenceWanted.length || !request.auto)) targets = [...targets, ref];
  if (request.auto) {
    const tries = triesFrom(host.autoTries, day);
    const plain = targets.filter((t) => !t.reference);
    // The big Lidl flyer comes in the automatic fetch on a computer whose confirmed notice named it; on a phone or tablet only by a tap (ADR 0012, #676).
    const hold = holdOver(host.largeHold);
    const largeOff = (t: ChainTarget): boolean =>
      host.mobile === true || !d.largeConfirmed || hold.active(day, t.market?.region ?? "");
    const kept = autoChains(plain, texts, items, day, tries, choices, migrate, { largeOff });
    const keptRef =
      ref && referenceWanted.length && targets.includes(ref)
        ? autoChains([ref], texts, referenceWanted, day, tries, choices, migrate, { regularOnly: true })
        : [];
    targets = [...kept, ...keptRef];
    if (!targets.length || d.abandoned()) return undefined;
  }
  return { targets, items, referenceWanted, choices, texts, migrate };
}
