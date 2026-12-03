// What the plan searched, once above "Not in this plan" (#342, ADR 0012): per chain of the plan what its prices note holds (offers only, earlier prices,
// regular catalog by name, paused, not fetched yet, no note, damaged) and a hint for reference prices. Display only: its buttons open the setting or the way
// back of the fetch bar's menu (a notice that answers and never fetches); nothing here starts a fetch.
import { formatDate, tr, type Key } from "../i18n";
import type { ReferenceHint, SourcesView } from "../shopPlanView";
import type { ChainSources } from "../shopPlanSources";

/** The words for what was read of one chain, in the order offers, earlier prices, regular prices. */
export function chainWhat(c: ChainSources): string {
  const keys: Key[] = c.damaged
    ? ["shopPlanSrcDamaged"]
    : c.noNote
      ? ["shopPlanSrcNoNote"]
      : c.regular === "none" && !c.earlier
        ? ["shopPlanSrcOffersOnly"]
        : c.regular === "wide" && !c.earlier
          ? ["shopPlanSrcWide"]
          : [
              "shopPlanSrcOffers",
              ...(c.earlier ? (["shopPlanSrcEarlier"] as Key[]) : []),
              ...(c.regular === "byName" ? (["shopPlanSrcRegular"] as Key[]) : []),
              ...(c.regular === "notYet" ? (["shopPlanSrcNotYet"] as Key[]) : []),
              ...(c.regular === "held" ? (["shopPlanSrcHeld"] as Key[]) : []),
              ...(c.regular === "wide" ? (["shopPlanSrcWide"] as Key[]) : []),
            ];
  const words = keys.map((k) => tr(k));
  if (c.paused && !c.damaged) words.push(tr("shopPlanSrcPaused", { date: formatDate(c.paused) }));
  return words.join(", ");
}

/** The hint's text for one item and for several (the count is in the text). */
const HINT: Record<ReferenceHint, readonly [one: Key, many: Key]> = {
  off: ["shopPlanRefOffOne", "shopPlanRefOffMany"],
  declined: ["shopPlanRefDeclinedOne", "shopPlanRefDeclinedMany"],
  paused: ["shopPlanRefPausedOne", "shopPlanRefPausedMany"],
  notFetched: ["shopPlanRefNotFetchedOne", "shopPlanRefNotFetchedMany"],
};

/** What "Fetch prices" does next for reference prices that are not fetched yet: it asks first (the second notice) or it fetches. Unset where it cannot (no button, no chain). */
export type RefStep = "ask" | "fetch";

export function SourcesNote(p: {
  sources: SourcesView;
  step?: RefStep;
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
  const next =
    s.hint === "notFetched" && p.step ? ` ${tr(p.step === "ask" ? "shopPlanRefStepAsk" : "shopPlanRefStepFetch")}` : "";
  const lines = [
    ...s.chains.map((c) => tr("shopPlanSrcLine", { chain: c.name, what: chainWhat(c) })),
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
