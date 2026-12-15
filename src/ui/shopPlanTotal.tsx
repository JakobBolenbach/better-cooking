// The top of the short page "Shopping plan" (#647): the one sentence, the one total with how many items have a price, the parts of the total behind a tap and the
// primary action. Display only; the sentence and the numbers come from src/shopPlanAdvice.ts. Part of the UI from src/ui/shopPlanPage.tsx (Preact).
import { tr } from "../i18n";
import { EPS } from "../money";
import { adviceText, breakdown, headline, headlineText, planAdvice } from "../shopPlanAdvice";
import type { PlanView } from "../shopPlanView";
import { Disclosure } from "./disclosure";
import { money, standInText } from "./shopPlanParts";
import type { PlanMode } from "./shopPlanUi";

/** What the total leaves out: beside variant buttons only items without any price (the others are in the number), else every item the plan does not buy that the number does not hold. */
function leftOutText(n: number, buttons: boolean): string {
  if (buttons) return n === 1 ? tr("shopPlanTotalNoPriceOne") : tr("shopPlanTotalNoPriceMany", { n });
  return n === 1 ? tr("shopPlanTotalMissingOne") : tr("shopPlanTotalMissingMany", { n });
}

/** The parts of the total, one line each; an "of which" line sits under the line it is a part of and is never larger than it. */
export function Breakdown({ view }: { view: PlanView }) {
  const b = breakdown(view);
  const lines: { text: string; sub?: boolean }[] = [{ text: tr("shopBreakdownBought", { sum: money(b.bought) }) }];
  if (b.boughtEstimated > EPS) lines.push({ text: standInText({ estimated: b.boughtEstimated }), sub: true });
  if (b.rest > EPS) {
    lines.push({
      text: tr(b.restKind === "unknown" ? "shopPlanTotalUnknown" : "shopPlanTotalNotBought", { sum: money(b.rest) }),
    });
    const inRest = standInText({ elsewhere: b.restElsewhere, estimated: b.restEstimated });
    if (inRest) lines.push({ text: inRest, sub: true });
  }
  if (b.stores > 0) lines.push({ text: tr("shopPlanTotalStores", { sum: money(b.stores) }) });
  if (b.travel > 0) lines.push({ text: tr("shopPlanTotalTravel", { sum: money(b.travel) }) });
  const n = view.missingLeftOut;
  return (
    <Disclosure class="rz-sp-woraus" closedLabel={tr("shopBreakdown")} openLabel={tr("shopBreakdown")}>
      <section class="rz-sp-gesamt">
        <ul class="rz-sp-aufschluss">
          {lines.map((l, i) => (
            <li key={i} class={l.sub ? "rz-leise rz-sp-davon" : undefined}>
              {l.text}
            </li>
          ))}
          <li class="rz-sp-aufschluss-summe">{tr("shopPlanTotal", { sum: money(b.total) })}</li>
        </ul>
        {n > 0 && <p class="rz-leise">{leftOutText(n, view.variants.length > 0)}</p>}
        {!view.travelCounted && view.withDistance > 0 && view.noDistance.length > 0 && (
          <p class="rz-leise">{tr("shopPlanNoDistance", { stores: view.noDistance.join(", ") })}</p>
        )}
      </section>
    </Disclosure>
  );
}

/** The recommendation: the sentence, the total with how many items have a price, the breakdown on tap and the one primary action. */
export function Recommendation(p: { view: PlanView; mode: PlanMode; items: number; onList?: () => void }) {
  const advice = planAdvice(p.view, p.mode);
  return (
    <section class="rz-sp-rat" role="status" aria-live="polite" aria-atomic="true">
      {advice && <p class="rz-sp-satz">{adviceText(advice)}</p>}
      <p class="rz-sp-gesamt-summe">{headlineText(headline(p.view, p.items))}</p>
      <Breakdown view={p.view} />
      {p.onList && (
        <button type="button" class="rz-knopf rz-knopf-haupt rz-sp-zur-liste" data-go-list onClick={p.onList}>
          {tr("shopGoList")}
        </button>
      )}
    </section>
  );
}
