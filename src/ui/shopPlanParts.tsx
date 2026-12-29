// Parts of the page "Shopping plan" (#238, ADR 0012): what a plan line says (facts and parts of a mixed buy, shown in the price sheet since #647; the fact that a product choice of the user in the Stores note applies, #673), the items
// without a price and the notes, both folded. Display only.
// Part of the UI from src/ui/shopPlanPage.tsx (Preact).
import { formatEuro } from "../storesView";
import { formatDate, locale, tr, type Key } from "../i18n";
import { namesUsual, type ElsewhereAt } from "../shopStandIns";
import { joinNames } from "../shopPlanAdvice";
import { todayIso } from "../parse";
import type { HintView, LineView, MissingView, MissingWhy, PartView, PlanView } from "../shopPlanView";
import { Disclosure } from "./disclosure";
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
    l.ownChoice ? tr("shopPlanOwnChoice") : "",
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

/** The packs of a mixed buy, one row each with its product and price. */
function Parts({ parts }: { parts: PartView[] }) {
  return (
    <ul class="rz-sp-teile">
      {parts.map((p, i) => (
        <li key={i} class="rz-sp-teil">
          <span class="rz-sp-text">
            <span class="rz-sp-name">{`${p.count} × ${p.pack}`}</span>
            {p.product && <span class="rz-sp-produkt">{p.product}</span>}
            {partFacts(p) && <span class="rz-leise rz-sp-fakten">{partFacts(p)}</span>}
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

/** What the plan says about one line: its title, the product, the facts, the packs of a mixed buy (the sheet of the price, on the page and on the shopping list). */
export function LineBody({ l }: { l: LineView }) {
  const facts = lineFacts(l);
  return (
    <span class="rz-sp-text">
      <span class="rz-sp-name">{l.title}</span>
      {l.product && <span class="rz-sp-produkt">{l.product}</span>}
      {facts && <span class="rz-leise rz-sp-fakten">{facts}</span>}
      {l.parts && <Parts parts={l.parts} />}
    </span>
  );
}

/** "davon 1,09 € mit Preis bei Kaufland, davon geschätzt 5,88 €": the two parts of a number that are not bought here (ADR 0016, A2; #732); the breakdown and the button use it alike. */
export const standInText = (p: { elsewhere?: number; elsewhereAt?: ElsewhereAt; estimated?: number }): string =>
  [
    p.elsewhere ? elsewhereText(p.elsewhere, p.elsewhereAt) : "",
    p.estimated ? tr("shopVariantEstimated", { sum: money(p.estimated) }) : "",
  ]
    .filter(Boolean)
    .join(", ");

const elsewhereText = (sum: number, at: ElsewhereAt = { items: 1, stores: [] }): string =>
  tr(at.items === 1 ? "shopVariantElsewhereOne" : "shopVariantElsewhereMany", {
    sum: money(sum),
    stores: joinNames(at.stores),
  });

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

export function missingText(m: MissingView, fullRange?: boolean): string {
  if (m.why?.kind === "pinned") return tr("shopPlanMissingPinned", { item: m.name, store: m.why.store });
  if (m.usual !== undefined && namesUsual(m.usual, m.elsewhere?.price, fullRange))
    return fullRange || !m.elsewhere
      ? tr("shopPlanMissingUsual", { item: m.name, price: money(m.usual) })
      : tr("shopPlanMissingElsewhereUsual", {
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

/** The items the plan does not buy, folded: the page is a short decision, the list is one tap away. */
export function Missing({
  items,
  fullRange,
  onOpen,
}: {
  items: MissingView[];
  fullRange?: boolean;
  /** Opens the sheet of an item (where the store is chosen, #659); unset: the lines are text. */
  onOpen?: (item: number) => void;
}) {
  if (items.length === 0) return null;
  const label = tr("shopFoldMissing", {
    label: tr(fullRange ? "shopPlanMissingUnknown" : "shopPlanMissing"),
    n: items.length,
  });
  return (
    <Disclosure class="rz-sp-fehlt" closedLabel={label} openLabel={label}>
      <ul class="rz-sp-liste">
        {items.map((m, i) => (
          <li key={i} class={onOpen ? "rz-sp-zeile rz-sp-reihe-zeile" : "rz-sp-zeile"}>
            {onOpen ? (
              <button
                type="button"
                class="rz-sp-reihe"
                aria-describedby={`rz-kaufen-hinweis-${m.index}`}
                onClick={() => onOpen(m.index)}
              >
                <span class="rz-sp-name">{missingText(m, fullRange)}</span>
                <span class="rz-sr" id={`rz-kaufen-hinweis-${m.index}`}>
                  {tr("listBuyAtHint")}
                </span>
              </button>
            ) : (
              missingText(m, fullRange)
            )}
          </li>
        ))}
      </ul>
    </Disclosure>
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

/** The state warnings of the plan (a date that is not valid, a damaged note, a failed search), in one hint box under the recommendation (design guide: one hint box, at the top). A damaged note is named here unless the summary of sources (`sourced`) already says it per chain. */
export function StateNotes({ view, sourced }: { view: PlanView; sourced?: boolean }) {
  const lines = [
    view.invalidToday ? tr("shopPlanBadToday") : "",
    view.damaged.length && !sourced ? tr("shopPlanDamaged", { stores: view.damaged.join(", ") }) : "",
    view.searchFailed.length ? tr("shopPlanSearchFailed", { stores: view.searchFailed.join(", ") }) : "",
  ].filter(Boolean);
  if (lines.length === 0) return null;
  return (
    <div class="rz-hinweis rz-hinweis-warn rz-sp-zustand" data-sp-state>
      <ul class="rz-sp-hinweise">
        {lines.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

/** The detour hints, the note that not every combination of stores was tried and the notes about the route, folded: the page is a short decision. */
export function Notes({ view, mode }: { view: PlanView; mode: PlanMode }) {
  const folded = [
    ...view.hints.map((h) => detourText(h, mode)),
    view.search.cut ? tr("shopPlanCut") : "",
    ...offRouteNotes(view),
  ].filter(Boolean);
  if (folded.length === 0) return null;
  const label = tr("shopFoldNotes", { n: folded.length });
  return (
    <Disclosure class="rz-sp-hinweis-falte" closedLabel={label} openLabel={label}>
      <ul class="rz-sp-hinweise">
        {folded.map((t, i) => (
          <li key={i} class="rz-hinweis">
            {t}
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}
