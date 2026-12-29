// Stores chosen by hand, made visible (#690, ADR 0012 amended 21.12.2026): a choice by hand (#659) stays binding, but the plan page always says why a store is in the plan because of it, what
// that costs in way, and how to take it back; a choice that cannot take effect (the store is not among the stores the planner may use) is shown once as not taking effect. "Because of the
// choice" means: the store is not in the plan the planner makes without the choices by hand (`withoutChoices`, one more plan run, only when a choice exists). Pure, no Obsidian, no network.
// Tested in tests/shopPlanChoice.test.ts.
import { EPS } from "./money";
import type { StandIn } from "./shopStandIns";
import { locale, tr } from "./i18n";
import { formatEuro } from "./storesView";
import { joinNames } from "./shopPlanAdvice";
import { runPlanSearch, type PlanInput } from "./shopPlanItems";
import type { TourBudget } from "./shopTour";
import type { PlanRequest, ShopPlan, ShopResult } from "./shopPlan";
import { PLAN_EVALUATIONS } from "./shopStopChoice";
import type { PinCause } from "./pinCauses";
import { routeView, type RouteView } from "./shopPlanRoute";
import type { PlanView } from "./shopPlanView";
import { formatKm } from "./ui/formatKm";

/** A store that is in the plan because of items the user chose to buy there. */
export interface ChoiceReason {
  store: string;
  /** The items chosen there, in the order of the list. */
  items: { item: number; name: string }[];
}
/** The choices by hand of one store that does not take effect: the store is not among the stores the planner may use. */
export interface DeadChoice {
  store: string;
  cause: PinCause;
  /** The id of the chain the name stands for, when it stands for one. */
  chain?: string;
  items: { item: number; name: string }[];
}
/** What the choices change, compared with the plan without them: the tour (km and minutes) and the number on top (what it would be without the choices). Each part only when known and worth saying. */
export interface Extra {
  way?: { km: number; min: number; max: number };
  without?: number;
}
export interface ChoiceView {
  reasons: ChoiceReason[];
  extra?: Extra;
  ineffective: DeadChoice[];
}

/**
 * The plan and the plan without the choices by hand, searched one after the other on one budget of evaluations (`PLAN_EVALUATIONS`); the second only when asked for and a choice exists. Returns
 * the pick of the variant to show (`storeCount`): the searches are done once, so a tap on a variant does not search again, and each pick works on its own copy of the budget the searches left.
 * `cut` of a pick: the stop choice ran out of evaluations (`capped`) or not every combination of stores was checked for the comparison run, so its stops and stores are not proven the best
 * and its tour says nothing reliable. `evaluations` is for tests.
 */
export function planSearches(
  input: PlanInput,
  req: PlanRequest,
  withWithout: boolean,
  evaluations = PLAN_EVALUATIONS,
): (storeCount?: number) => { result: ShopResult; without?: ShopResult; cut?: true } {
  const budget: TourBudget = { left: evaluations };
  const first = runPlanSearch(input, { ...req, budget });
  const free = withWithout ? withoutChoices(input) : null;
  const second = free ? runPlanSearch(free, { ...req, budget }) : null;
  return (storeCount) => {
    const result = first(storeCount);
    if (!second) return { result };
    const without = second(storeCount);
    return { result, without, ...(without.capped || without.cut ? { cut: true as const } : {}) };
  };
}

/** The plan and the plan without the choices by hand for the request's own `storeCount`: see `planSearches`. */
export const runPlans = (
  input: PlanInput,
  req: PlanRequest,
  withWithout: boolean,
  evaluations = PLAN_EVALUATIONS,
): { result: ShopResult; without?: ShopResult; cut?: true } =>
  planSearches(input, req, withWithout, evaluations)(req.storeCount);

/** The input without the choices by hand; null when there is none (nothing to compare with). */
export function withoutChoices(input: PlanInput): PlanInput | null {
  if (!input.items.some((it) => it.pin)) return null;
  const items = input.items.map((it) => {
    const copy = { ...it };
    delete copy.pin;
    return copy;
  });
  return { ...input, items };
}

const visited = (plan: ShopPlan | null | undefined): Set<string> =>
  new Set((plan?.stores ?? []).filter((s) => !s.nothingToBuy).map((s) => s.name));

/** The longer way the choices cause: the tour of the plan minus the tour of the plan without them, in km and minutes. */
function extraWay(route: RouteView | null, without: RouteView | null): Extra["way"] {
  if (!route || !without) return undefined;
  const km = Math.round((route.total.km - without.total.km) * 10) / 10;
  const max = route.total.max - without.total.max;
  return km > 0 && max > 0 ? { km, min: Math.max(0, route.total.min - without.total.min), max } : undefined;
}

/** The choices of items at stores the planner may not use, per store. */
function deadChoices(input: PlanInput, pins: Readonly<Record<number, string>>): DeadChoice[] {
  const by = new Map<string, DeadChoice>();
  input.items.forEach((it, item) => {
    if (!it.pin || pins[item] !== undefined) return;
    const why = input.pinWhy?.[it.pin] ?? { cause: "other" as const };
    const g = by.get(it.pin) ?? {
      store: it.pin,
      cause: why.cause,
      ...(why.chain ? { chain: why.chain } : {}),
      items: [],
    };
    g.items.push({ item, name: it.name });
    by.set(it.pin, g);
  });
  return [...by.values()];
}

/**
 * The reasons for the page: every store of the plan that the choices by hand brought in, what the choices add (way and price), and the choices that do not take effect. Undefined when there is
 * nothing to say. `without` is the result of the plan run on `withoutChoices(input)` with the same request; without it no reason is known (only the choices that do not take effect).
 */
export function choiceView(a: {
  plan: ShopPlan;
  input: PlanInput;
  pins: Readonly<Record<number, string>>;
  route: RouteView | null;
  without?: ShopResult;
  /** The number on top of the plan shown and of the plan without the choices (the same function builds both, src/shopPlanView.ts). */
  shown: number;
  shownWithout?: number;
  /** The comparison run was cut by the budget: no km and no euro. */
  cut?: true;
}): ChoiceView | undefined {
  const { plan, input, pins, without } = a;
  const now = visited(plan);
  const before = visited(without?.best);
  const reasons: ChoiceReason[] = [];
  if (without)
    for (const store of new Set(Object.values(pins))) {
      if (!now.has(store) || before.has(store)) continue;
      const items = Object.keys(pins)
        .map(Number)
        .filter((i) => pins[i] === store)
        .sort((x, y) => x - y)
        .map((item) => ({ item, name: input.items[item]?.name ?? "" }));
      reasons.push({ store, items });
    }
  const ineffective = deadChoices(input, pins);
  if (reasons.length === 0 && ineffective.length === 0) return undefined;
  const route = without?.best ? routeView(without.best, input.home, input.homeText, without.offRoute) : null;
  const known = reasons.length > 0 && !a.cut;
  const way = known ? extraWay(a.route, route) : undefined;
  const differs = a.shownWithout !== undefined && Math.abs(a.shown - a.shownWithout) >= 0.05;
  // The number is exact only when the comparison removes what the one button removes: one reason line and no other choice by hand anywhere.
  const only = reasons.length === 1 && Object.values(pins).every((s) => s === reasons[0].store);
  const sum = known && differs && only ? a.shownWithout : undefined;
  const extra =
    way || sum !== undefined ? { ...(way ? { way } : {}), ...(sum !== undefined ? { without: sum } : {}) } : undefined;
  return { reasons, ...(extra ? { extra } : {}), ineffective };
}

/** Names of items for a button: up to three ("A, B und C"), more: the first two and "und N weitere". */
export const itemsName = (items: readonly { name: string }[]): string =>
  items.length > 3
    ? tr("shopChoiceItemsMore", {
        items: items
          .slice(0, 2)
          .map((i) => i.name)
          .join(", "),
        n: items.length - 2,
      })
    : joinNames(items.map((i) => i.name));

/** "Penny ist dabei, weil du Knoblauch dort kaufen willst." The reason line names every item. */
export const reasonText = (r: ChoiceReason): string =>
  tr("shopChoiceWhy", { store: r.store, items: joinNames(r.items.map((i) => i.name)) });

/** What the choices change: "Das macht den Weg ca. 2,4 km und 3–5 Min. länger. Ohne diese Ladenwahl läge die Summe oben bei ca. 11,67 €."; one for one store, one for several. */
export function extraText(extra: Extra, several: boolean): string {
  const out: string[] = [];
  if (extra.way) {
    const { km, min, max } = extra.way;
    const way = tr("shopChoiceExtraWay", { km: formatKm(km), min, max });
    out.push(tr(several ? "shopChoiceExtraAll" : "shopChoiceExtra", { way }));
  }
  if (extra.without !== undefined)
    out.push(tr(several ? "shopChoiceWithoutAll" : "shopChoiceWithout", { sum: formatEuro(extra.without, locale()) }));
  return out.join(" ");
}

/** "Edeka: Butter und Mehl, kein Laden dieser Kette in deiner Läden-Notiz": a store whose choices do not take effect, with the cause. */
export const deadText = (d: DeadChoice): string =>
  tr("shopChoiceDeadRow", { store: d.store, items: joinNames(d.items.map((i) => i.name)), why: tr(DEAD_WHY[d.cause]) });

const DEAD_WHY = {
  unknown: "shopChoiceDeadUnknown",
  noStore: "shopChoiceDeadNoStore",
  outside: "shopChoiceDeadOutside",
  noPlace: "shopChoiceDeadNoPlace",
  insideOff: "shopChoiceDeadInsideOff",
  noCoords: "shopChoiceDeadNoCoords",
  searchNone: "shopChoiceDeadSearchNone",
  searchFailed: "shopChoiceDeadFailed",
  noPrices: "shopChoiceDeadNoPrices",
  region: "shopChoiceDeadRegion",
  off: "shopChoiceDeadOff",
  other: "shopChoiceDeadOther",
} as const;

/** The cheapest real price of an item at a used store other than `store` (an estimate is no price to name), or undefined. */
export function cheapestOther(
  view: PlanView,
  item: number,
  store: string | undefined,
): { store: string; price: number } | undefined {
  const all = Object.entries(view.storePrices[item] ?? {}).filter(([name, p]) => name !== store && !p.estimate);
  return all.map(([name, p]) => ({ store: name, price: p.price })).sort((a, b) => a.price - b.price)[0];
}

/**
 * What the sheet of an item without a price at the plan's store says: where the plan buys it and has no price, the cheapest price of another store, and why the store is in the plan when a
 * choice by hand did it (not in the sheet of an item chosen there itself: the user knows). Without a store of the plan: that no store of it has a price, or that none is known at all.
 * `counted` is the estimate the row shows and the sums hold (#732), named with its source.
 */
export function sheetNoPrice(
  view: PlanView,
  item: number,
  store: string | undefined,
  nowhere: boolean,
  counted?: { text: string; small: string; source: StandIn["source"]; price: number; from?: string },
): string {
  const best = cheapestOther(view, item, store);
  const parts: string[] = [];
  if (store) parts.push(tr("shopSheetNoPriceAt", { store }));
  else parts.push(tr(nowhere && !best ? "listSheetNoPriceAnywhere" : "listSheetNoPriceText"));
  if (counted) parts.push(tr("shopSheetCounted", { source: counted.small, price: counted.text }));
  // What is counted may be that very price: the store's own, or the usual price of the same amount. It is said once.
  const said =
    !!best &&
    (best.store === counted?.from || (counted?.source === "usual" && Math.abs(best.price - counted.price) <= EPS));
  if (best && !said)
    parts.push(tr("shopSheetCheapest", { store: best.store, price: formatEuro(best.price, locale()) }));
  const why = store ? view.choice?.reasons.find((r) => r.store === store) : undefined;
  if (why && !why.items.some((i) => i.item === item)) parts.push(reasonText(why));
  return parts.join(" ");
}
