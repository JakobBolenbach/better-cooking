// What the plan searched, once above "Not in this plan" (#342, ADR 0012): per chain of the plan what its prices note holds (offers only, earlier prices,
// regular catalog by name, paused, not fetched yet, no note, damaged) and a hint for reference prices. Display only: its buttons open the setting or the way
// back of the fetch bar's menu (a notice that answers and never fetches); nothing here starts a fetch.
import { formatDate, tr, type Key } from "../i18n";
import type { RefStep } from "../shopPlanMissing";
import type { ReferenceHint, SourcesView } from "../shopPlanView";
import type { ChainSources } from "../shopPlanSources";

/** The words of a chain that has no offers page: its regular prices, and the day offers its note holds. */
function noOffersKeys(c: ChainSources): Key[] {
  const regular: Partial<Record<ChainSources["regular"], Key>> = {
    byName: "shopPlanSrcRegular",
    notYet: "shopPlanSrcNotYet",
    held: "shopPlanSrcHeld",
  };
  const key = regular[c.regular];
  return [...(key ? [key] : []), ...(c.dayOffers ? (["shopPlanSrcDayOffers"] as Key[]) : [])];
}

/** What a chain's note and the fetch say besides the rows: the words that follow when "Fetch prices" can ask the chain (a promise only where it holds). */
function noteKeys(c: ChainSources, canFetch: boolean, canLarge: boolean): Key[] {
  const ready = c.fetch === "ready" && canFetch;
  // A chain with one big download is fetched by its own button only: named where that button is on the page, no promise otherwise.
  const large: Key[] = c.fetch === "large" && canLarge ? ["shopPlanSrcLargeButton"] : [];
  if (c.foreign) return ["shopPlanSrcForeign"];
  if (c.damaged) return ["shopPlanSrcDamaged", ...(ready ? (["shopPlanSrcRewrites"] as Key[]) : large)];
  if (c.noNote) return ["shopPlanSrcNoNote", ...(ready ? (["shopPlanSrcCreates"] as Key[]) : large)];
  // A chain without an offers page (REWE) never reads "offers": its regular prices by name, and the offers of the fetch day when the note holds such rows.
  if (c.noOffers) return noOffersKeys(c);
  if (c.regular === "none" && !c.earlier) return ["shopPlanSrcOffersOnly"];
  if (c.regular === "wide" && !c.earlier) return ["shopPlanSrcWide"];
  return [
    "shopPlanSrcOffers",
    ...(c.earlier ? (["shopPlanSrcEarlier"] as Key[]) : []),
    ...(c.regular === "byName" ? (["shopPlanSrcRegular"] as Key[]) : []),
    ...(c.regular === "notYet" ? (["shopPlanSrcNotYet"] as Key[]) : []),
    ...(c.regular === "held" ? (["shopPlanSrcHeld"] as Key[]) : []),
    ...(c.regular === "wide" ? (["shopPlanSrcWide"] as Key[]) : []),
  ];
}

/** The words for what was read of one chain, in the order offers, earlier prices, regular prices. */
export function chainWhat(c: ChainSources, canFetch = true, canLarge = false): string {
  const words = noteKeys(c, canFetch, canLarge).map((k) => tr(k, { button: tr("fetchLargeButton") }));
  const noteless = c.damaged || c.noNote || c.foreign;
  if (c.fetch === "notTarget" && !noteless) words.push(tr("shopPlanSrcNotTarget"));
  if (c.regionUnknown) words.push(tr("shopPlanSrcRegionUnknown", { search: tr("nearSearch") }));
  if (c.paused && !noteless && c.fetch !== "notTarget")
    words.push(tr("shopPlanSrcPaused", { date: formatDate(c.paused) }));
  return words.join(", ");
}

/** The hint's text for one item and for several (the count is in the text). */
const HINT: Record<ReferenceHint, readonly [one: Key, many: Key]> = {
  off: ["shopPlanRefOffOne", "shopPlanRefOffMany"],
  declined: ["shopPlanRefDeclinedOne", "shopPlanRefDeclinedMany"],
  paused: ["shopPlanRefPausedOne", "shopPlanRefPausedMany"],
  notFetched: ["shopPlanRefNotFetchedOne", "shopPlanRefNotFetchedMany"],
};

/** The sentence after the hint that says what "Fetch prices" does next (only where the hint is about fetching and the button can fetch); the pause says it asks all the same. */
function nextText(hint: ReferenceHint | undefined, step: RefStep | undefined): string {
  if (!step || (hint !== "notFetched" && hint !== "paused")) return "";
  const key: Key =
    step === "ask" ? "shopPlanRefStepAsk" : hint === "paused" ? "shopPlanRefStepNow" : "shopPlanRefStepFetch";
  return ` ${tr(key)}`;
}

export function SourcesNote(p: {
  sources: SourcesView;
  step?: RefStep;
  /** The page has a "Fetch prices" button (it fetches at least one chain); unset counts as yes. Without it no line promises that a fetch creates or rewrites a note. */
  canFetch?: boolean;
  /** The page shows the button of a chain with one big download (Lidl's flyer). */
  canLarge?: boolean;
  onSettings?: () => void;
  onAllow?: () => void;
}) {
  const { sources: s } = p;
  const button =
    s.hint === "off" && p.onSettings
      ? { label: "shopPlanRefSetting" as const, onClick: p.onSettings }
      : s.hint === "declined" && p.onAllow
        ? { label: "shopPlanRefAllow" as const, onClick: p.onAllow }
        : undefined;
  const next = nextText(s.hint, p.step);
  const lines = [
    ...s.chains.map((c) =>
      tr("shopPlanSrcLine", { chain: c.name, what: chainWhat(c, p.canFetch !== false, p.canLarge === true) }),
    ),
    ...(s.reference.length > 0 ? [tr("shopPlanSrcReference", { chains: s.reference.join(", ") })] : []),
  ];
  return (
    <section class="rz-sp-quellen" data-sources>
      <h2 class="rz-sp-kopf">{tr("shopPlanSrcHead")}</h2>
      {lines.length > 0 && (
        <>
          <p class="rz-leise">{tr("shopPlanSrcIntro")}</p>
          <ul class="rz-sp-liste">
            {lines.map((l, i) => (
              <li key={i} class="rz-sp-zeile">
                {l}
              </li>
            ))}
          </ul>
        </>
      )}
      {s.hint && (
        <div class="rz-hinweis" role="note" data-reference-hint={s.hint}>
          <p>
            {tr(HINT[s.hint][s.unpriced === 1 ? 0 : 1], {
              n: s.unpriced,
              ...(s.referencePaused ? { date: formatDate(s.referencePaused) } : {}),
            })}
            {next}
          </p>
          {button && (
            <button type="button" class="rz-knopf rz-knopf-klein" onClick={button.onClick}>
              {tr(button.label)}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
