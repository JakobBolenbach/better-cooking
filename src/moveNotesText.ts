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
  receipts: "moveKindReceipts",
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
  const kind = trIn(lang, KIND_KEYS[m.kind]);
  const moves = m.receipts ?? [];
  const line =
    m.kind === "receipts"
      ? trIn(lang, "moveReceiptsLine", {
          n: moves.filter((r) => r.noteTo).length,
          o: moves.filter((r) => r.original).length,
          from: m.from,
          to: m.to,
          links,
        })
      : trIn(lang, "moveLine", { kind, from: m.from, to: m.to, links });
  if (m.collision) return [line, trIn(lang, COLLISION_KEYS[m.collision])];
  return m.blocked ? [line, trIn(lang, "moveReceiptsBlocked", { n: m.blocked })] : [line];
}

/** What the plugin cannot see (the preview names it), and the state of Obsidian's setting for links. */
export function moveWarnings(plan: MovePlan, lang: Lang): string[] {
  const links = plan.updatesLinks === undefined ? [] : [trIn(lang, plan.updatesLinks ? "moveLinksOn" : "moveLinksOff")];
  return [...links, trIn(lang, "moveWarnProcessor"), trIn(lang, "moveWarnQueries"), trIn(lang, "moveWarnDevices")];
}
