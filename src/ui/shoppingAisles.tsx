// The shopping list page by category (#233, #247): the sort control and the open rows of a section under small headings in the
// order of the walk through the store. View only (src/aisles.ts); the rows are the same objects as without it.
import type { JSX } from "preact";
import { useMemo } from "preact/hooks";
import { groupByAisle, type AisleId } from "../aisles";
import type { ShoppingRow } from "../shoppingEdit";
import { locale, tr } from "../i18n";
import { orderRows, SHOPPING_SORTS, type ShoppingSort } from "../shoppingSort";

export const AISLE_LABEL = {
  produce: "aisleProduce",
  bakery: "aisleBakery",
  dairy: "aisleDairy",
  meat: "aisleMeat",
  dry: "aisleDry",
  cans: "aisleCans",
  spices: "aisleSpices",
  sweets: "aisleSweets",
  frozen: "aisleFrozen",
  drinks: "aisleDrinks",
  household: "aisleHousehold",
  other: "aisleOther",
} as const satisfies Record<AisleId, Parameters<typeof tr>[0]>;

const SORT_LABEL = {
  aisle: "shoppingSortAisle",
  store: "shoppingSortStore",
  az: "shoppingSortAz",
  za: "shoppingSortZa",
} as const satisfies Record<ShoppingSort, Parameters<typeof tr>[0]>;

/** The spelled-out names for screen readers; the chips show "A–Z" and "Z–A". */
const SORT_NAME = {
  aisle: "shoppingSortAisle",
  store: "shoppingSortStoreName",
  az: "shoppingSortAzName",
  za: "shoppingSortZaName",
} as const satisfies Record<ShoppingSort, Parameters<typeof tr>[0]>;

/** One group of three chips (four where a plan can be shown: "by store"); the pressed one is the order of the open rows. */
export function SortSwitch(p: { sort: ShoppingSort; onChange: (sort: ShoppingSort) => void; withStore?: boolean }) {
  return (
    <div class="rz-ek-sortschalter" role="group" aria-label={tr("shoppingSort")}>
      <span class="rz-ek-fuer" aria-hidden="true">
        {tr("shoppingSortLabel")}
      </span>
      {SHOPPING_SORTS.filter((s) => s !== "store" || p.withStore).map((s) => (
        <button
          key={s}
          type="button"
          class={`rz-chip rz-ek-chip${p.sort === s ? " an" : ""}`}
          aria-pressed={p.sort === s}
          aria-label={tr(SORT_NAME[s])}
          onClick={() => p.onChange(s)}
        >
          {tr(SORT_LABEL[s])}
        </button>
      ))}
    </div>
  );
}

/** The open rows of one section: a plain list, or one list per category under a heading. */
export function SectionRows(p: {
  rows: ShoppingRow[];
  sort: ShoppingSort;
  /** Heading level: one below the section's own heading, or the page's first level when the section has none. */
  level: "h2" | "h3";
  row: (r: ShoppingRow) => JSX.Element;
}) {
  const byAisle = p.sort === "aisle";
  const groups = useMemo(() => (byAisle ? groupByAisle(p.rows) : []), [byAisle, p.rows]);
  const lang = locale();
  const sorted = useMemo(() => (byAisle ? [] : orderRows(p.rows, p.sort, lang)), [byAisle, p.sort, p.rows, lang]);
  if (!byAisle) return <ul class="rz-ek-liste">{sorted.map(p.row)}</ul>;
  const Heading = p.level;
  return (
    <div class="rz-ek-regale">
      {groups.map((g) => (
        <section key={g.aisle} class="rz-ek-regal">
          <Heading class="rz-ek-regal-titel">{tr(AISLE_LABEL[g.aisle])}</Heading>
          <ul class="rz-ek-liste">{g.rows.map(p.row)}</ul>
        </section>
      ))}
    </div>
  );
}
