// What the plan searched, once above "Not in this plan" (#342, ADR 0012): per chain of the plan what its prices note holds (offers only, earlier prices,
// regular catalog by name, paused, not fetched yet, no note) and a hint for reference prices. Display only: its buttons open the setting or the way back
// of the fetch bar's menu (a notice that answers and never fetches); nothing here starts a fetch.
import { formatDate, tr, type Key } from "../i18n";
import type { ReferenceHint, SourcesView } from "../shopPlanView";
import type { ChainSources } from "../shopPlanSources";

/** The words for what was read of one chain, in the order offers, earlier prices, regular prices. */
export function chainWhat(c: ChainSources): string {
  const keys: Key[] = c.noNote
    ? ["shopPlanSrcNoNote"]
    : c.regular === "none" && !c.earlier
      ? ["shopPlanSrcOffersOnly"]
      : [
          "shopPlanSrcOffers",
          ...(c.earlier ? (["shopPlanSrcEarlier"] as Key[]) : []),
          ...(c.regular === "byName" ? (["shopPlanSrcRegular"] as Key[]) : []),
          ...(c.regular === "notYet" ? (["shopPlanSrcNotYet"] as Key[]) : []),
          ...(c.regular === "held" ? (["shopPlanSrcHeld"] as Key[]) : []),
        ];
  const words = keys.map((k) => tr(k));
  if (c.paused) words.push(tr("shopPlanSrcPaused", { date: formatDate(c.paused) }));
  return words.join(", ");
}

const HINT: Record<ReferenceHint, Key> = {
  off: "shopPlanRefOff",
  declined: "shopPlanRefDeclined",
  notFetched: "shopPlanRefNotFetched",
};

export function SourcesNote(p: { sources: SourcesView; onSettings?: () => void; onAllow?: () => void }) {
  const { sources: s } = p;
  const button =
    s.hint === "off" && p.onSettings
      ? { label: "shopPlanRefSetting" as const, onClick: p.onSettings }
      : s.hint === "declined" && p.onAllow
        ? { label: "shopPlanRefAllow" as const, onClick: p.onAllow }
        : undefined;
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
          <p>{tr(HINT[s.hint], { n: s.unpriced })}</p>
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
