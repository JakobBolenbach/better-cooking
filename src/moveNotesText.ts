// What the dialog of the move command says (ADR 0015): one line per move, the reason of a collision, what the plugin cannot see. Plain text: paths come from
// the vault and are never turned into markup. Pure, no Obsidian; tests/moveNotesView.test.ts.
import { trIn, type Lang } from "./i18n";
import type { MoveItem, MoveKind } from "./moveNotesPlan";
import type { MovePlan } from "./moveNotesService";

const KIND_KEYS = {
  shoppingList: "moveKindShoppingList",
  mealPlan: "moveKindMealPlan",
  storesNote: "moveKindStoresNote",
  cardsNote: "moveKindCardsNote",
  prices: "moveKindPrices",
  recipes: "moveKindRecipes",
} as const satisfies Record<MoveKind, string>;

const COLLISION_KEYS = {
  exists: "moveCollisionExists",
  case: "moveCollisionCase",
  twice: "moveCollisionTwice",
  pair: "moveCollisionPair",
} as const;

/** One move as a line, and the reason below it if a collision blocks it. */
export function moveLines(m: MoveItem, lang: Lang): string[] {
  const links = m.links === 1 ? trIn(lang, "moveLinksOne") : trIn(lang, "moveLinksMany", { n: m.links });
  const line = trIn(lang, "moveLine", { kind: trIn(lang, KIND_KEYS[m.kind]), from: m.from, to: m.to, links });
  return m.collision ? [line, trIn(lang, COLLISION_KEYS[m.collision])] : [line];
}

/** What the plugin cannot see (the preview names it), and the state of Obsidian's setting for links. */
export function moveWarnings(plan: MovePlan, lang: Lang): string[] {
  const links = plan.updatesLinks === undefined ? [] : [trIn(lang, plan.updatesLinks ? "moveLinksOn" : "moveLinksOff")];
  return [...links, trIn(lang, "moveWarnProcessor"), trIn(lang, "moveWarnQueries"), trIn(lang, "moveWarnDevices")];
}
