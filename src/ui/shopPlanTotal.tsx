// The top of the short page "Shopping plan" (#647): the one sentence, the one total ("ca. 38,72 € für 4 von 12 Artikeln", the same as the plan line of the shopping
// list), what the plan costs in all behind a tap, and the one primary action. Display only; the sentence and the numbers come from src/shopPlanAdvice.ts and
// src/shoppingByStore.ts. Part of the UI from src/ui/shopPlanPage.tsx (Preact).
import { tr } from "../i18n";
import { adviceText, breakdown, headlineText, planAdvice } from "../shopPlanAdvice";
import type { PlanView } from "../shopPlanView";
import type { LineTotals } from "../shoppingByStore";
import { Disclosure } from "./disclosure";
import { money, standInText } from "./shopPlanParts";
import type { PlanMode } from "./shopPlanUi";

/** What the total leaves out: beside variant buttons only items without any price (the others are in the number), else every item the plan does not buy that the number does not hold. */
function leftOutText(n: number, buttons: boolean): string {
  if (buttons) return n === 1 ? tr("shopPlanTotalNoPriceOne") : tr("shopPlanTotalNoPriceMany", { n });
  return n === 1 ? tr("shopPlanTotalMissingOne") : tr("shopPlanTotalMissingMany", { n });
}

/** An "of which" line is shown only where it says something the line above does not: not when it is the whole of it. */
const part = (sum: number, of: number): number => (sum > 0 && sum !== of ? sum : 0);

/** The full cost of the plan in lines that add up: the items (the top total), the rest the plan does not buy, extra stores, travel, and the plan total. */
export function Breakdown({ view }: { view: PlanView }) {
  const b = breakdown(view);
  const lines: { text: string; sub?: boolean }[] = [{ text: tr("shopBreakdownBought", { sum: money(b.items) }) }];
  if (part(b.itemsEstimated, b.items)) lines.push({ text: standInText({ estimated: b.itemsEstimated }), sub: true });
  if (b.rest > 0) {
    lines.push({
      text: tr(b.restKind === "unknown" ? "shopPlanTotalUnknown" : "shopPlanTotalNotBought", { sum: money(b.rest) }),
    });
    const inRest = standInText({ elsewhere: b.restElsewhere, estimated: part(b.restEstimated, b.rest) });
    if (inRest) lines.push({ text: inRest, sub: true });
  }
  if (b.stores > 0) lines.push({ text: tr("shopPlanTotalStores", { sum: money(b.stores) }) });
  if (b.travel > 0) lines.push({ text: tr("shopPlanTotalTravel", { sum: money(b.travel) }) });
  const n = view.missingLeftOut;
  const noDistance = !view.travelCounted && view.withDistance > 0 && view.noDistance.length > 0;
  // Nothing beyond the items: the top total is the whole cost and there is nothing to open.
  if (b.rest === 0 && b.stores === 0 && b.travel === 0 && !noDistance) return null;
  return (
    <Disclosure class="rz-sp-woraus" closedLabel={tr("shopBreakdown")} openLabel={tr("shopBreakdown")}>
      <section class="rz-sp-gesamt">
        <ul class="rz-sp-aufschluss">
          {lines.map((l, i) => (
            <li key={i} class={l.sub ? "rz-leise rz-sp-davon" : undefined}>
              {l.text}
            </li>
          ))}
          <li class="rz-sp-aufschluss-summe">{tr("shopBreakdownTotal", { sum: money(b.total) })}</li>
        </ul>
        {n > 0 && <p class="rz-leise">{leftOutText(n, view.variants.length > 0)}</p>}
        {noDistance && <p class="rz-leise">{tr("shopPlanNoDistance", { stores: view.noDistance.join(", ") })}</p>}
      </section>
    </Disclosure>
  );
}

/** The recommendation: the sentence and the total (a live region), the breakdown on tap and the one action. `loud` is false where something else on the page is the primary button (the fetch bar asks for a fetch). */
export function Recommendation(p: {
  view: PlanView;
  mode: PlanMode;
  totals: LineTotals;
  onList?: () => void;
  loud: boolean;
}) {
  const advice = planAdvice(p.view, p.mode);
  return (
    <section class="rz-sp-rat">
      <div role="status" aria-live="polite" aria-atomic="true" class="rz-sp-rat-kopf">
        {advice && <p class="rz-sp-satz">{adviceText(advice)}</p>}
        <p class="rz-sp-gesamt-summe">{headlineText(p.totals)}</p>
      </div>
      <Breakdown view={p.view} />
      {p.onList && (
        <button
          type="button"
          class={`rz-knopf${p.loud ? " rz-knopf-haupt" : ""} rz-sp-zur-liste`}
          data-go-list
          onClick={p.onList}
        >
          {tr("shopGoList")}
        </button>
      )}
    </section>
  );
}
