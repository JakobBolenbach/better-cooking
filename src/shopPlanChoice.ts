// Stores chosen by hand, made visible (#690, ADR 0012 amended 21.12.2026): a choice by hand (#659) stays binding, but the plan page always says why a store is in the plan because of it, what
// that costs in way, and how to take it back; a choice that cannot take effect (the store is not among the stores the planner may use) is shown once as not taking effect. "Because of the
// choice" means: the store is not in the plan the planner makes without the choices by hand (`withoutChoices`, one more plan run, only when a choice exists). Pure, no Obsidian, no network.
// Tested in tests/shopPlanChoice.test.ts.
import { locale, tr } from "./i18n";
import { formatEuro } from "./storesView";
import { runPlan, type PlanInput } from "./shopPlanItems";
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
/** What the choices add to the plan, compared with the plan without them: the tour (km and minutes) and the price (euro, the number of the plan's ranking). Each part only when known and worth saying. */
export interface Extra {
  way?: { km: number; min: number; max: number };
  euro?: number;
}
export interface ChoiceView {
  reasons: ChoiceReason[];
  extra?: Extra;
  ineffective: DeadChoice[];
}

/** The plan and the plan without the choices by hand, one run after the other on one budget of evaluations (`PLAN_EVALUATIONS`); the second only when asked for and a choice exists. */
export function runPlans(
  input: PlanInput,
  req: PlanRequest,
  withWithout: boolean,
): { result: ShopResult; without?: ShopResult } {
  const budget = { left: PLAN_EVALUATIONS };
  const result = runPlan(input, { ...req, budget });
  const free = withWithout ? withoutChoices(input) : null;
  return { result, ...(free ? { without: runPlan(free, { ...req, budget }) } : {}) };
}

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

/** What the choices cost in the plan's number (the ranking of both plans); only a difference of at least 5 cents. */
const extraEuro = (plan: ShopPlan, without: ShopPlan | null | undefined): number | undefined => {
  if (!without) return undefined;
  const d = Math.round((plan.ranking - without.ranking) * 100) / 100;
  return d >= 0.05 ? d : undefined;
};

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
  const way = reasons.length ? extraWay(a.route, route) : undefined;
  const euro = reasons.length ? extraEuro(plan, without?.best) : undefined;
  return {
    reasons,
    ...(way || euro ? { extra: { ...(way ? { way } : {}), ...(euro ? { euro } : {}) } } : {}),
    ineffective,
  };
}

/** The items of a reason as a name: "Knoblauch", or "Knoblauch und 2 weitere". */
export const itemsName = (items: readonly { name: string }[]): string =>
  items.length > 1 ? tr("shopChoiceItemsMore", { item: items[0].name, n: items.length - 1 }) : (items[0]?.name ?? "");

/** "Penny ist dabei, weil du Knoblauch dort kaufen willst." (more items: "Knoblauch und 2 weitere"). */
export const reasonText = (r: ChoiceReason): string =>
  tr("shopChoiceWhy", { store: r.store, items: itemsName(r.items) });

/** What the choices add: "Das macht den Weg ca. 2,4 km und 3–5 Min. länger und den Einkauf ca. 1,20 € teurer."; one sentence for one store, one for several ("Zusammen ..."). */
export function extraText(extra: Extra, several: boolean): string {
  const parts: string[] = [];
  if (extra.way) {
    const { km, min, max } = extra.way;
    parts.push(tr("shopChoiceExtraWay", { km: formatKm(km), min, max }));
  }
  if (extra.euro) parts.push(tr("shopChoiceExtraCost", { sum: formatEuro(extra.euro, locale()) }));
  return tr(several ? "shopChoiceExtraAll" : "shopChoiceExtra", { parts: parts.join(` ${tr("shopAdviceAnd")} `) });
}

/** "Edeka: Butter und Mehl, kein Laden dieser Kette in der Läden-Notiz": a store whose choices do not take effect, with the cause. */
export const deadText = (d: DeadChoice): string =>
  tr("shopChoiceDeadRow", { store: d.store, items: itemsName(d.items), why: tr(DEAD_WHY[d.cause]) });

const DEAD_WHY = {
  unknown: "shopChoiceDeadUnknown",
  noStore: "shopChoiceDeadNoStore",
  outside: "shopChoiceDeadOutside",
  off: "shopChoiceDeadOff",
  searchFailed: "shopChoiceDeadFailed",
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
 */
export function sheetNoPrice(view: PlanView, item: number, store: string | undefined, nowhere: boolean): string {
  const best = cheapestOther(view, item, store);
  const parts: string[] = [];
  if (store) parts.push(tr("shopSheetNoPriceAt", { store }));
  else parts.push(tr(nowhere && !best ? "listSheetNoPriceAnywhere" : "listSheetNoPriceText"));
  if (best) parts.push(tr("shopSheetCheapest", { store: best.store, price: formatEuro(best.price, locale()) }));
  const why = store ? view.choice?.reasons.find((r) => r.store === store) : undefined;
  if (why && !why.items.some((i) => i.item === item)) parts.push(reasonText(why));
  return parts.join(" ");
}
