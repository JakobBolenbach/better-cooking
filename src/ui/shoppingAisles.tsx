// The shopping list page by category (#233): the switch and the open rows of a section under small headings in the
// order of the walk through the store. View only (src/aisles.ts); the rows are the same objects as without it.
import type { JSX } from "preact";
import { useMemo } from "preact/hooks";
import { groupByAisle, type AisleId } from "../aisles";
import type { ShoppingRow } from "../shoppingEdit";
import { tr } from "../i18n";

const LABEL = {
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

export function AisleSwitch(p: { on: boolean; onToggle: (on: boolean) => void }) {
  return (
    <div class="rz-ek-regalschalter">
      <button
        type="button"
        class={`rz-chip rz-ek-chip${p.on ? " an" : ""}`}
        aria-pressed={p.on}
        onClick={() => p.onToggle(!p.on)}
      >
        {tr("shoppingByAisle")}
      </button>
    </div>
  );
}

/** The open rows of one section: a plain list, or one list per category under a heading. `id` keeps heading ids apart. */
export function SectionRows(p: {
  id: string;
  rows: ShoppingRow[];
  byAisle: boolean;
  /** Heading level: one below the section's own heading, or the page's first level when the section has none. */
  level: "h2" | "h3";
  row: (r: ShoppingRow) => JSX.Element;
}) {
  const groups = useMemo(() => (p.byAisle ? groupByAisle(p.rows) : []), [p.byAisle, p.rows]);
  if (!p.byAisle) return <ul class="rz-ek-liste">{p.rows.map(p.row)}</ul>;
  const Heading = p.level;
  return (
    <div class="rz-ek-regale">
      {groups.map((g) => {
        const id = `rz-ek-regal-${p.id}-${g.aisle}`;
        return (
          <section key={g.aisle} class="rz-ek-regal" aria-labelledby={id}>
            <Heading id={id} class="rz-ek-regal-titel">
              {tr(LABEL[g.aisle])}
            </Heading>
            <ul class="rz-ek-liste">{g.rows.map(p.row)}</ul>
          </section>
        );
      })}
    </div>
  );
}
