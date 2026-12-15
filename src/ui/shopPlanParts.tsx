// Parts of the page "Shopping plan" (#238, ADR 0012): the store sections, the total and the notes under the plan. Display only.
// Part of the UI from src/ui/shopPlanPage.tsx (Preact).
import { EPS, cents } from "../money";
import { formatEuro } from "../storesView";
import { formatDate, locale, tr, type Key } from "../i18n";
import { todayIso } from "../parse";
import { MAX_CANDIDATES } from "../shopPrices";
import type { HintView, LineView, MissingView, MissingWhy, PartView, PlanView, StoreView } from "../shopPlanView";
import { legText } from "./shopPlanRoute";
import type { PlanMode } from "./shopPlanUi";

export const money = (n: number): string => formatEuro(n, locale());

/** "20.11." or "20 Nov" within this year, the full date otherwise. */
export function shortDate(iso: string): string {
  const full = formatDate(iso);
  return iso.slice(0, 4) === todayIso().slice(0, 4) ? full.replace(/\s?\d{4}$/, "") : full;
}

/** "Offer until 12 Dec", "from ..." or just "offer"; empty for a regular price. */
function offerText(p: Pick<LineView, "offer" | "from" | "until">): string {
  return p.until
    ? tr("priceOfferUntil", { date: formatDate(p.until) })
    : p.from
      ? tr("priceOfferFrom", { date: formatDate(p.from) })
      : p.offer
        ? tr("shopPlanOffer")
        : "";
}

/** What is worth knowing about a price: brand, the general item, offer dates, app only, and its age (small for a regular price). */
export function lineFacts(l: LineView): string {
  // A mixed buy names offers per part.
  const offer = l.parts ? "" : offerText(l);
  // A mixed buy names offers and age per part.
  const age = l.parts
    ? ""
    : l.old
      ? l.seen
        ? tr("shopPlanOld", { date: shortDate(l.seen) })
        : tr("shopPlanOldNoDate")
      : l.seen && !l.offer
        ? tr(l.product ? "shopPlanRegularOn" : "priceSeenOn", { date: shortDate(l.seen) })
        : l.seen && l.offer && l.product
          ? tr("shopPlanFetchedOn", { date: shortDate(l.seen) }) // a fetched offer: the day it was fetched, next to "offer until"
          : "";
  return [
    l.need && l.estimatedAll && l.pieceGrams
      ? tr("shopPlanNeedPieces", { amount: l.need, n: l.estimatedAll, g: l.pieceGrams })
      : l.need && l.bunches && l.bunchGrams
        ? tr(l.bunches === 1 ? "shopPlanNeedBunchOne" : "shopPlanNeedBunches", {
            amount: l.need,
            n: l.bunches,
            g: l.bunchGrams,
          })
        : l.need
          ? tr("shopPlanNeed", { amount: l.need })
          : "",
    l.estimatedNeed ? tr("shopPlanNeedEstimated", { amount: l.estimatedNeed }) : "",
    l.estimated ? tr("shopPlanEstimated", { amount: l.estimated }) : "",
    l.estimatedAll && !(l.need && l.pieceGrams)
      ? tr(l.pieceGrams ? "shopPlanEstimatedAllWeight" : "shopPlanEstimatedAll", {
          n: l.estimatedAll,
          g: l.pieceGrams ?? "",
        })
      : "",
    l.bunchGrams && !(l.need && l.bunches) ? tr("shopPlanBunch", { g: l.bunchGrams }) : "",
    l.estimatedPieces ? tr("shopPlanEstimatedPieces", { n: l.estimatedPieces }) : "",
    l.unchecked ? tr("shopPlanUnchecked") : "",
    l.brand,
    l.cheaper ? tr("shopPlanCostsMore", { extra: money(l.cheaper.extra), product: l.cheaper.product }) : "",
    l.earlier ? tr("shopPlanEarlier") : "",
    l.aiNo ? tr("shopPlanAiNo") : "",
    l.substitute ? tr("shopPlanSubstitute", { product: l.product ?? "" }) : "",
    l.deposit ? tr("shopPlanDeposit", { sum: money(l.deposit) }) : "",
    l.label ? tr("shopPlanFor", { item: l.label }) : "",
    l.ownExpired ? tr("shopPlanOwnExpired") : "",
    offer,
    l.appOnly ? tr("priceApp") : "",
    age,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** What a click on a line's product actions asks for: the choice of the line, and "no", "yes" or taking back a "yes". */
export type PlanChoice = NonNullable<LineView["choice"]>;
export type OnChoice = (choice: PlanChoice, what: "no" | "yes" | "undo") => void;

/** "Not this product" and "Always this one" of a line that names a fetched product (written to the Stores note, src/productChoices.ts). */
function ChoiceActions({
  choice,
  product,
  onChoice,
}: {
  choice: NonNullable<LineView["choice"]>;
  product: string;
  onChoice: OnChoice;
}) {
  return (
    <span class="rz-sp-wahlzeile">
      <button
        type="button"
        class="rz-knopf rz-knopf-klein"
        aria-label={tr("shopPlanNotThisFor", { product })}
        onClick={() => onChoice(choice, "no")}
      >
        {tr("shopPlanNotThis")}
      </button>
      <button
        type="button"
        class="rz-knopf rz-knopf-klein"
        aria-label={tr("shopPlanAlwaysFor", { product })}
        aria-pressed={choice.always}
        onClick={() => onChoice(choice, choice.always ? "undo" : "yes")}
      >
        {choice.always ? tr("shopPlanAlwaysSet") : tr("shopPlanAlways")}
      </button>
    </span>
  );
}

/** The packs of a mixed buy, one row each with its product, price and choice. */
function Parts({ parts, onChoice }: { parts: PartView[]; onChoice?: OnChoice }) {
  return (
    <ul class="rz-sp-teile">
      {parts.map((p, i) => (
        <li key={i} class="rz-sp-teil">
          <span class="rz-sp-text">
            <span class="rz-sp-name">{`${p.count} × ${p.pack}`}</span>
            {p.product && <span class="rz-sp-produkt">{p.product}</span>}
            {partFacts(p) && <span class="rz-leise rz-sp-fakten">{partFacts(p)}</span>}
            {p.choice && p.product && onChoice && (
              <ChoiceActions choice={p.choice} product={p.product} onChoice={onChoice} />
            )}
          </span>
          <span class="rz-sp-preis">{money(p.price)}</span>
        </li>
      ))}
    </ul>
  );
}

/** How old the price of a part is: marked when it is old, small for a regular price, nothing for an offer. */
const partAge = (p: PartView): string =>
  p.old
    ? p.seen
      ? tr("shopPlanOld", { date: shortDate(p.seen) })
      : tr("shopPlanOldNoDate")
    : p.seen && !p.offer
      ? tr(p.product ? "shopPlanRegularOn" : "priceSeenOn", { date: shortDate(p.seen) })
      : p.seen && p.offer && p.product
        ? tr("shopPlanFetchedOn", { date: shortDate(p.seen) })
        : "";

/** The facts of one part of a mixed buy: brand, offer, earlier price, AI mark, deposit. */
const partFacts = (p: PartView): string =>
  [
    p.brand,
    p.earlier ? tr("shopPlanEarlier") : "",
    p.aiNo ? tr("shopPlanAiNo") : "",
    p.substitute ? tr("shopPlanSubstitute", { product: p.product ?? "" }) : "",
    p.deposit ? tr("shopPlanDeposit", { sum: money(p.deposit) }) : "",
    offerText(p),
    p.appOnly ? tr("priceApp") : "",
    partAge(p),
  ]
    .filter(Boolean)
    .join(" · ");

/** What the plan says about one line: its title, the product, the facts, the packs of a mixed buy and the product choices (the page's row and the sheet of the shopping list). */
export function LineBody({ l, onChoice }: { l: LineView; onChoice?: OnChoice }) {
  return (
    <span class="rz-sp-text">
      <span class="rz-sp-name">{l.title}</span>
      {l.product && <span class="rz-sp-produkt">{l.product}</span>}
      {lineFacts(l) && <span class="rz-leise rz-sp-fakten">{lineFacts(l)}</span>}
      {l.parts && <Parts parts={l.parts} onChoice={onChoice} />}
      {l.choice && onChoice && <ChoiceActions choice={l.choice} product={l.product ?? l.title} onChoice={onChoice} />}
    </span>
  );
}

function StoreSection({ store, onChoice }: { store: StoreView; onChoice?: OnChoice }) {
  return (
    <section class="rz-sp-laden">
      <h2 class="rz-sp-kopf" data-sp-laden={store.n || undefined}>
        {store.n ? tr("shopPlanBuyAtN", { n: store.n, store: store.name }) : tr("shopPlanBuyAt", { store: store.name })}
      </h2>
      {store.stop && (
        <p class="rz-leise rz-sp-halt">
          {[store.stop.name, store.stop.address, store.leg ? legText(store.leg) : ""].filter(Boolean).join(" · ")}
        </p>
      )}
      {store.priceMarket && store.stop && (
        <p class="rz-leise rz-sp-halt">{tr("shopPlanMarketNote", { market: store.priceMarket })}</p>
      )}
      {store.offRoute && <p class="rz-leise rz-sp-halt">{tr("shopRouteOffMark")}</p>}
      {store.known && (
        <p class="rz-leise rz-sp-bekannt">{tr("shopPlanKnown", { known: store.known.known, total: store.known.of })}</p>
      )}
      {store.nothingToBuy ? (
        <p class="rz-leise">{tr("shopPlanNothingHere")}</p>
      ) : (
        <ul class="rz-sp-liste">
          {store.lines.map((l, i) => (
            <li key={i} class="rz-sp-zeile">
              <LineBody l={l} onChoice={onChoice} />
              <span class={l.old ? "rz-sp-preis rz-sp-alt" : "rz-sp-preis"}>{money(l.price)}</span>
            </li>
          ))}
        </ul>
      )}
      {!store.nothingToBuy && <p class="rz-sp-summe">{tr("shopPlanSubtotal", { sum: money(store.sum) })}</p>}
    </section>
  );
}

export function StoreSections({ stores, onChoice }: { stores: StoreView[]; onChoice?: OnChoice }) {
  return (
    <>
      {stores.map((s) => (
        <StoreSection key={s.name} store={s} onChoice={onChoice} />
      ))}
    </>
  );
}

/** "davon nicht in diesem Plan 1,00 €, davon geschätzt 5,88 €": the two parts of a number that are not bought here, named as the owner confirmed them (ADR 0016, A2); the total and the button use it alike. */
export const standInText = (p: { elsewhere?: number; estimated?: number }): string =>
  [
    p.elsewhere ? tr("shopVariantElsewhere", { sum: money(p.elsewhere) }) : "",
    p.estimated ? tr("shopVariantEstimated", { sum: money(p.estimated) }) : "",
  ]
    .filter(Boolean)
    .join(", ");

/** The two parts of the total that the plan does not buy at a real price of its own stores, once under the number ("davon nicht in diesem Plan 1,00 €, davon geschätzt 5,88 €"). */
function partsLine(view: PlanView) {
  const text = standInText(view);
  return text ? (
    <p class="rz-leise" data-stand-in>
      {text}
    </p>
  ) : null;
}

/** What the total leaves out: beside variant buttons only items without any price (the others are in the number), else every item the plan does not buy that the number does not hold. */
function leftOutText(n: number, buttons: boolean): string {
  if (buttons) return n === 1 ? tr("shopPlanTotalNoPriceOne") : tr("shopPlanTotalNoPriceMany", { n });
  return n === 1 ? tr("shopPlanTotalMissingOne") : tr("shopPlanTotalMissingMany", { n });
}

/**
 * Total with the parts that add up to it (bought items, not bought, extra stores, travel when it counts), the two "davon" parts under it (they are parts of the
 * total, not further terms: an estimate the plan buys is inside "bought items" and inside "davon geschätzt"), what it leaves out, and the travel note when it does not count.
 */
export function Total({ view }: { view: PlanView }) {
  const notBought = cents(view.shown - view.total);
  const parts = [
    tr("shopPlanTotalItems", { sum: money(view.priceSum) }),
    notBought > EPS
      ? tr(view.fullRange ? "shopPlanTotalUnknown" : "shopPlanTotalNotBought", { sum: money(notBought) })
      : "",
    view.storeCost > 0 ? tr("shopPlanTotalStores", { sum: money(view.storeCost) }) : "",
    view.travelCounted && view.travelCost > 0 ? tr("shopPlanTotalTravel", { sum: money(view.travelCost) }) : "",
  ].filter(Boolean);
  const buttons = view.variants.length > 0;
  const n = view.missingLeftOut;
  return (
    <section class="rz-sp-gesamt" role="status" aria-live="polite" aria-atomic="true">
      <p class="rz-sp-gesamt-summe">{tr("shopPlanTotal", { sum: money(view.shown) })}</p>
      <p class="rz-leise">{parts.join(" · ")}</p>
      {partsLine(view)}
      {n > 0 && <p class="rz-leise">{leftOutText(n, buttons)}</p>}
      {!view.travelCounted && view.withDistance > 0 && view.noDistance.length > 0 && (
        <p class="rz-leise">{tr("shopPlanNoDistance", { stores: view.noDistance.join(", ") })}</p>
      )}
    </section>
  );
}

const KIND: Record<string, Key> = {
  weight: "shopPlanKindWeight",
  volume: "shopPlanKindVolume",
  count: "shopPlanKindCount",
  other: "shopPlanKindOther",
  unreadable: "shopPlanKindUnreadable",
  loose: "shopPlanKindLoose",
};

function unitText(item: string, why: Extract<MissingWhy, { kind: "unit" }>): string {
  const have = why.have.map((k) => tr(KIND[k] ?? "shopPlanKindOther")).join(", ");
  const need = why.need === "none" ? tr("shopPlanNeedNone") : why.needText;
  const wantsPiece = why.need === "none" || why.need === "count";
  const wantsMeasure = why.need === "weight" || why.need === "volume";
  const fix = why.have.includes("loose")
    ? tr("shopPlanFixPack")
    : wantsPiece
      ? tr("shopPlanFixPiece")
      : wantsMeasure
        ? tr("shopPlanFixWeight")
        : "";
  return `${tr("shopPlanMissingUnit", { item, have, need })} ${fix}`.trim();
}

function missingText(m: MissingView, fullRange?: boolean): string {
  if (m.usual !== undefined && fullRange) return tr("shopPlanMissingUsual", { item: m.name, price: money(m.usual) });
  if (m.usual !== undefined && m.elsewhere && Math.abs(m.usual - m.elsewhere.price) > EPS)
    return tr("shopPlanMissingElsewhereUsual", {
      item: m.name,
      price: money(m.elsewhere.price),
      store: m.elsewhere.store,
      usual: money(m.usual),
    });
  if (m.substitute)
    return tr("shopPlanMissingSubstitute", {
      item: m.name,
      price: money(m.substitute.price),
      store: m.substitute.store,
    });
  if (m.elsewhere)
    return tr("shopPlanMissingElsewhere", { item: m.name, price: money(m.elsewhere.price), store: m.elsewhere.store });
  if (m.why?.kind === "unit") return unitText(m.name, m.why);
  if (m.why?.kind === "expired") return tr("shopPlanMissingExpired", { item: m.name });
  if (m.why?.kind === "appOnly") return tr("shopPlanMissingApp", { item: m.name });
  return tr("shopPlanMissingNone", { item: m.name });
}

export function Missing({ items, fullRange }: { items: MissingView[]; fullRange?: boolean }) {
  if (items.length === 0) return null;
  return (
    <section class="rz-sp-fehlt">
      <h2 class="rz-sp-kopf">{tr(fullRange ? "shopPlanMissingUnknown" : "shopPlanMissing")}</h2>
      <ul class="rz-sp-liste">
        {items.map((m, i) => (
          <li key={i} class="rz-sp-zeile">
            {missingText(m, fullRange)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A detour says what the store and the way cost; the advice to drop it only comes when the items are sold elsewhere on the plan. */
function detourText(h: HintView, mode: PlanMode): string {
  const items = h.items.join(", ");
  const saves = h.saves !== undefined;
  return [
    tr("shopPlanDetour", { store: h.store, items, costs: money(h.costs) }),
    saves && h.saves! > 0 ? tr("shopPlanDetourSaves", { sum: money(h.saves!) }) : "",
    saves ? (mode === "chosen" ? tr("shopPlanDetourUntick") : tr("shopPlanDetourDrop")) : "",
    h.alsoAt ? tr("shopPlanDetourAlso", { items, store: h.alsoAt }) : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** The stores not on the route: those with a hand distance have their drive counted, the others not. */
function offRouteNotes(view: PlanView): string[] {
  const hand = new Set(view.offRouteHand);
  const plain = view.offRoute.filter((n) => !hand.has(n));
  return [
    plain.length ? tr("shopRouteOff", { stores: plain.join(", ") }) : "",
    hand.size ? tr("shopRouteOffHand", { stores: view.offRoute.filter((n) => hand.has(n)).join(", ") }) : "",
  ];
}

/** Detours, stores left out, stores without prices and a date that is not valid. A damaged note is named here unless the summary of sources (`sourced`) already says it per chain. */
export function Notes({ view, mode, sourced }: { view: PlanView; mode: PlanMode; sourced?: boolean }) {
  const lines = [
    ...view.hints.map((h) => detourText(h, mode)),
    view.leftOut.length ? tr("shopPlanLeftOut", { n: MAX_CANDIDATES, stores: view.leftOut.join(", ") }) : "",
    view.noPrices.length ? tr("shopPlanNoPrices", { stores: view.noPrices.join(", ") }) : "",
    ...offRouteNotes(view),
    view.invalidToday ? tr("shopPlanBadToday") : "",
    view.damaged.length && !sourced ? tr("shopPlanDamaged", { stores: view.damaged.join(", ") }) : "",
    view.searchFailed.length ? tr("shopPlanSearchFailed", { stores: view.searchFailed.join(", ") }) : "",
  ].filter(Boolean);
  if (lines.length === 0) return null;
  return (
    <ul class="rz-sp-hinweise">
      {lines.map((t, i) => (
        <li key={i} class="rz-hinweis">
          {t}
        </li>
      ))}
    </ul>
  );
}
