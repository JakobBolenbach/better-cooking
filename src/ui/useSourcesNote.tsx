// The summary of what the plan searched, as the page draws it (#342): the model of the plan (src/shopPlanMissing.ts) and the state of the fetch bar's
// notices it needs. Its button that asks the way back opens the bar's notice (a notice that answers and never fetches). Part of the UI from
// src/ui/shopPlanPage.tsx (Preact).
import type { ComponentChildren } from "preact";
import { useMemo, useState } from "preact/hooks";
import { barModel } from "../fetchBar";
import type { PricesApi } from "../fetchProgress";
import type { Settings } from "../settings";
import type { PlanInput } from "../shopPlanItems";
import { pageSources, refStep, type ReferenceFlags } from "../shopPlanMissing";
import type { SourcesView } from "../shopPlanView";
import { SourcesNote } from "./shopPlanSources";
import { useSearchVersion } from "./useSearchVersion";

/** What the hook needs of the page. */
export interface SourcesKit {
  prices?: PricesApi;
  stores: string;
  catalogs?: Record<string, string>;
  /** The stop ids the plan visits by chain id (src/visitedMarkets.ts): the market the bar's fetch asks. */
  visited?: Record<string, string>;
  settings: Settings;
  today: string;
  onSettings?: () => void;
}

export interface SourcesUse {
  /** The note to draw under the plan (or where it is empty), or undefined. */
  note: ComponentChildren;
  /** For the fetch bar: counts the taps on the hint's "Allow" and the answers of its notices. */
  bar: { openBack: number; onAnswer: () => void };
}

/** The setting and this device's answer to the reference box (the fetch API knows the device); asked each time, a change draws the page again. */
export const referenceFlags = (k: SourcesKit): ReferenceFlags => ({
  on: k.settings.shopReference,
  declined: k.prices?.referenceDeclined?.(k.stores, k.catalogs) === true,
});

export function useSourcesNote(
  k: SourcesKit,
  reference: ReferenceFlags,
  input: PlanInput,
  inPlan: SourcesView | undefined,
  empty: string | null,
): SourcesUse {
  // Counts the taps on the hint's button that asks the way back of the fetch bar, and the answers of the bar's notices (the device's answer is read again).
  const [backAsk, setBackAsk] = useState(0);
  const [answered, setAnswered] = useState(0);
  const { prices } = k;
  const sources = pageSources(inPlan, empty, input, reference, k.today);
  const hint = sources?.hint;
  // What the bar shows: worked out only where a line needs it (the hint's step, a note that "Fetch prices" or the flyer button would write); it parses every note.
  const needsBar =
    !!prices &&
    (hint === "notFetched" ||
      hint === "paused" ||
      !!sources?.chains.some((c) => (c.noNote || c.damaged) && (c.fetch === "ready" || c.fetch === "large")));
  // The answers of the store searches live on the device: a search that changes one (the Stores note stays) works the model out again.
  const searched = useSearchVersion(prices);
  const bar = useMemo(
    () =>
      needsBar
        ? barModel(
            k.stores,
            k.catalogs ?? {},
            k.today,
            true,
            prices?.searches?.(k.stores),
            prices?.foundRegions?.(k.stores),
            k.visited,
          )
        : undefined,
    [needsBar, prices, k.stores, k.catalogs, k.today, searched, k.visited],
  );
  const step = useMemo(
    () =>
      hint === "notFetched" || hint === "paused"
        ? refStep((bar?.fetchable ?? 0) > 0, prices?.referenceAsk?.(k.stores, k.catalogs) === true)
        : undefined,
    [hint, bar, prices, k.stores, k.catalogs, answered],
  );
  const note = sources && (
    <SourcesNote
      sources={sources}
      step={step}
      canFetch={!!prices && (bar?.fetchable ?? 0) > 0}
      canLarge={bar?.large?.due === true}
      onSettings={k.onSettings}
      onAllow={prices?.referenceDeclined ? () => setBackAsk((n) => n + 1) : undefined}
    />
  );
  return { note, bar: { openBack: backAsk, onAnswer: () => setAnswered((n) => n + 1) } };
}
