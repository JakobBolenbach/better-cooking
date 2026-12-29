// The top of the short page "Shopping plan" (#647): the one sentence, the one total ("ca. 11,36 €", the plan total, with "5 von 6 Artikeln mit Preis" under it, the same
// number and count as the plan line of the shopping list), what the plan costs in all behind a tap, and the one primary action. Display only; the sentence and the numbers come from src/shopPlanAdvice.ts and
// src/shoppingByStore.ts. Part of the UI from src/ui/shopPlanPage.tsx (Preact).
import type { ComponentChildren } from "preact";
import { tr } from "../i18n";
import { adviceText, breakdown, headlineCount, headlineText, planAdvice } from "../shopPlanAdvice";
import type { PlanView } from "../shopPlanView";
import type { LineTotals } from "../shoppingByStore";
import { Disclosure } from "./disclosure";
import { money, standInText } from "./shopPlanParts";
import type { PlanMode } from "./shopPlanUi";

/** What the total leaves out: the items without any price (#732; every other item is in the number). */
const leftOutText = (n: number): string =>
  n === 1 ? tr("shopPlanTotalNoPriceOne") : tr("shopPlanTotalNoPriceMany", { n });

/** The items with a real price in the number: those the plan buys at one, and those counted at the price of another store (ADR 0016, A2). */
const realPrices = (bought: number, view: PlanView): number =>
  bought + Object.values(view.standIns).filter((s) => s.source === "elsewhere").length;

/** The full cost of the plan in lines that add up to the top number: the items it buys, the rest it does not buy, extra stores, travel, and the plan total. An "of which" line is a part of the line above it. */
export function Breakdown({
  view,
  totals,
}: {
  view: PlanView;
  totals?: Pick<LineTotals, "known" | "priced" | "open">;
}) {
  const b = breakdown(view);
  const lines: { text: string; sub?: boolean }[] = [{ text: tr("shopBreakdownBought", { sum: money(b.items) }) }];
  if (b.itemsEstimated > 0) lines.push({ text: standInText({ estimated: b.itemsEstimated }), sub: true });
  if (b.rest > 0) {
    lines.push({
      text: tr(b.restKind === "unknown" ? "shopPlanTotalUnknown" : "shopPlanTotalNotBought", { sum: money(b.rest) }),
    });
    // In a plan with a full-range store the price not known is an estimate by its nature: a line that says it again adds nothing.
    const estimate = b.restKind === "unknown" && b.restEstimated === b.rest ? 0 : b.restEstimated;
    const inRest = standInText({ elsewhere: b.restElsewhere, estimated: estimate });
    if (inRest) lines.push({ text: inRest, sub: true });
  }
  if (b.stores > 0) lines.push({ text: tr("shopPlanTotalStores", { sum: money(b.stores) }) });
  if (b.travel > 0) lines.push({ text: tr("shopPlanTotalTravel", { sum: money(b.travel) }) });
  const n = view.missingLeftOut;
  const noDistance = !view.travelCounted && view.withDistance > 0 && view.noDistance.length > 0;
  // Real prices are counted apart from the estimates in the number (ADR 0016, A2), here only, so it does not compete with the count under the total (#732).
  const guessed = !!totals && totals.known < totals.priced;
  // Nothing beyond the items: the top total is the whole cost and there is nothing to open.
  if (b.rest === 0 && b.stores === 0 && b.travel === 0 && !noDistance && !guessed) return null;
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
        {totals && (
          <p class="rz-leise">{tr("shopBreakdownReal", { known: realPrices(totals.known, view), of: totals.open })}</p>
        )}
        {n > 0 && <p class="rz-leise">{leftOutText(n)}</p>}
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
  /** Under the sentence, before the breakdown: what the sentence offers to do (the maximum of stores, #675). */
  extra?: ComponentChildren;
  /** Said to a screen reader in the live region once, not shown (the maximum was raised). */
  said?: string;
}) {
  const advice = planAdvice(p.view, p.mode, p.totals);
  return (
    <section class="rz-sp-rat">
      <div role="status" aria-live="polite" aria-atomic="true" class="rz-sp-rat-kopf">
        {advice && (
          <p class="rz-sp-satz" tabIndex={-1}>
            {adviceText(advice)}
          </p>
        )}
        {p.said && <p class="rz-sr">{p.said}</p>}
        <p class="rz-sp-gesamt-summe">{headlineText(p.totals)}</p>
        <p class="rz-leise rz-sp-anzahl">{headlineCount(p.totals)}</p>
      </div>
      {p.extra}
      <Breakdown view={p.view} totals={p.totals} />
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
