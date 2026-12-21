// Stores chosen by hand, made visible (#690, ADR 0012 amended 21.12.2026): a choice by hand (#659) stays binding, but the plan page always says why a store is in the plan because of it, what
// that costs in way, and how to take it back; a choice that cannot take effect (the store is not among the stores the planner may use) is shown once as not taking effect. "Because of the
// choice" means: the store is not in the plan the planner makes without the choices by hand (`withoutChoices`, one more plan run, only when a choice exists). Pure, no Obsidian, no network.
// Tested in tests/shopPlanChoice.test.ts.
import { locale, tr } from "./i18n";
import { formatEuro } from "./storesView";
import type { PlanInput } from "./shopPlanItems";
import type { ShopPlan, ShopResult } from "./shopPlan";
import { routeView, type RouteView } from "./shopPlanRoute";
import type { PlanView } from "./shopPlanView";
import { formatKm } from "./ui/formatKm";

/** A store that is in the plan because of items the user chose to buy there. */
export interface ChoiceReason {
  store: string;
  /** The items chosen there, in the order of the list. */
  items: { item: number; name: string }[];
}
/** A choice by hand that does not take effect: the store is not among the stores the planner may use. */
export interface DeadChoice {
  item: number;
  name: string;
  store: string;
}
export interface ChoiceView {
  reasons: ChoiceReason[];
  /** What the choices add to the plan's tour compared with the plan without them; unset when unknown (no tour, a store without a position) or not longer. */
  extra?: { km: number; min: number; max: number };
  ineffective: DeadChoice[];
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
function extraWay(route: RouteView | null, without: RouteView | null): ChoiceView["extra"] {
  if (!route || !without) return undefined;
  const km = Math.round((route.total.km - without.total.km) * 10) / 10;
  const min = route.total.min - without.total.min;
  const max = route.total.max - without.total.max;
  return km > 0 && max > 0 ? { km, min: Math.max(0, min), max } : undefined;
}

/**
 * The reasons for the page: every store of the plan that the choices by hand brought in, the extra way, and the choices that do not take effect. Undefined when there is nothing to say.
 * `without` is the result of the plan run on `withoutChoices(input)` with the same request; without it no reason is known (only the choices that do not take effect).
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
  const ineffective = input.items.flatMap((it, item) =>
    it.pin && pins[item] === undefined ? [{ item, name: it.name, store: it.pin }] : [],
  );
  if (reasons.length === 0 && ineffective.length === 0) return undefined;
  const route = without?.best ? routeView(without.best, input.home, input.homeText, without.offRoute) : null;
  const extra = reasons.length ? extraWay(a.route, route) : undefined;
  return { reasons, ...(extra ? { extra } : {}), ineffective };
}

/** "Penny ist dabei, weil du Knoblauch dort kaufen willst." (more items: "Knoblauch und 2 weitere"). */
export function reasonText(r: ChoiceReason): string {
  const first = r.items[0]?.name ?? "";
  const rest = r.items.length - 1;
  return tr("shopChoiceWhy", {
    store: r.store,
    items: rest > 0 ? tr("shopChoiceItemsMore", { item: first, n: rest }) : first,
  });
}

/** The longer way: one sentence for one store, one for several ("Zusammen ..."). */
export function extraText(extra: NonNullable<ChoiceView["extra"]>, several: boolean): string {
  return tr(several ? "shopChoiceExtraAll" : "shopChoiceExtra", {
    km: formatKm(extra.km),
    min: extra.min,
    max: extra.max,
  });
}

/** The cheapest real price of an item at a used store other than `store` (an estimate is no price to name), or undefined. */
export function cheapestOther(
  view: PlanView,
  item: number,
  store: string | undefined,
): { store: string; price: number } | undefined {
  const all = Object.entries(view.storePrices[item] ?? {}).filter(([name, p]) => name !== store && !p.estimate);
  return all.map(([name, p]) => ({ store: name, price: p.price })).sort((a, b) => a.price - b.price)[0];
}

/** What the sheet of an item without a price at the plan's store says: where the plan buys it and has no price, the cheapest price elsewhere, and why the store is in the plan when a choice by hand did it. */
export function sheetNoPrice(view: PlanView, item: number, store: string | undefined, nowhere: boolean): string {
  const best = cheapestOther(view, item, store);
  const parts: string[] = [];
  parts.push(store ? tr("shopSheetNoPriceAt", { store }) : tr("listSheetNoPriceText"));
  if (best) parts.push(tr("shopSheetCheapest", { store: best.store, price: formatEuro(best.price, locale()) }));
  else if (nowhere) parts.push(tr("listSheetNoPriceAnywhere"));
  const why = store ? view.choice?.reasons.find((r) => r.store === store) : undefined;
  if (why) parts.push(reasonText(why));
  return parts.join(" ");
}

/** "Knoblauch bei Penny": a choice that does not take effect. */
export const deadText = (d: DeadChoice): string => tr("shopChoiceDeadRow", { item: d.name, store: d.store });
