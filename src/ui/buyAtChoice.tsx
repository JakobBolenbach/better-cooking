// The "Buy at" choice of the price sheet (#659, #673): one quiet list of rows (radio semantics), "Automatic" first, then the stores of the plan, then the other used stores folded
// under "More stores" when there are many. A row says the store and, where the plan has one, the item's price there; the one chosen carries a tick as well as the accent, so colour is
// not the only sign. Arrow keys move the focus (one tab stop for the group), Space or Enter chooses. One component for the shopping list and the plan page. Part of the UI (Preact).
import { useRef } from "preact/hooks";
import { tr } from "../i18n";
import { money } from "./shopPlanParts";
import { Disclosure } from "./disclosure";
import { Icon } from "./icons";
import type { BuyAt } from "./buyAt";

/** More used stores than this are folded under "More stores" (a phone has no room for a long list). */
const FOLD_OVER = 4;

/** The row to focus after an arrow key: the next or previous one of the group, round the ends; Home and End jump to the ends. */
export function nextRow(key: string, at: number, count: number): number | null {
  if (key === "ArrowDown" || key === "ArrowRight") return (at + 1) % count;
  if (key === "ArrowUp" || key === "ArrowLeft") return (at - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

function Row(p: { label: string; extra?: string; price?: number; on: boolean; tab: boolean; pick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={p.on}
      tabIndex={p.tab ? 0 : -1}
      class={`rz-kaufen-zeile${p.on ? " an" : ""}`}
      onClick={p.pick}
    >
      <span class="rz-kaufen-haken" aria-hidden="true">
        {p.on && <Icon n="haken" large={18} />}
      </span>
      <span class="rz-kaufen-name">
        {p.label}
        {p.extra && <span class="rz-leise"> · {p.extra}</span>}
      </span>
      {p.price !== undefined && <span class="rz-kaufen-preis">{money(p.price)}</span>}
    </button>
  );
}

export function BuyAtChoice({ buy }: { buy: BuyAt }) {
  const group = useRef<HTMLDivElement>(null);
  const fold = buy.others.length > FOLD_OVER;
  const byHand = buy.current !== undefined;
  const inFold = fold && byHand && buy.others.includes(buy.current as string);
  const store = (name: string) => (
    <Row
      key={name}
      label={name}
      {...(buy.prices[name] !== undefined ? { price: buy.prices[name] } : {})}
      on={name === buy.current}
      tab={name === buy.current}
      pick={() => buy.pick(name)}
    />
  );
  // One tab stop for the group: the chosen row, else "Automatic".
  const onKey = (e: KeyboardEvent) => {
    const rows = [...(group.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])].filter(
      (r) => !r.closest("details:not([open])"),
    );
    const to = nextRow(e.key, rows.indexOf(e.target as HTMLElement), rows.length);
    if (to === null || !rows.length) return;
    e.preventDefault();
    rows[to]?.focus();
  };
  return (
    <div class="rz-sp-text rz-preis-kaufen">
      <span class="rz-sp-name" id="rz-kaufen-titel">
        {tr("shopBuyAt")}
      </span>
      <div class="rz-kaufen-liste" role="radiogroup" aria-labelledby="rz-kaufen-titel" ref={group} onKeyDown={onKey}>
        <Row
          label={tr("shopBuyAuto")}
          {...(buy.auto ? { extra: buy.auto } : {})}
          on={!byHand}
          tab={!byHand}
          pick={() => buy.pick(undefined)}
        />
        {buy.stops.map(store)}
        {!fold && buy.others.map(store)}
        {fold && (
          <Disclosure
            class="rz-kaufen-mehr"
            closedLabel={tr("shopBuyMore")}
            openLabel={tr("shopBuyMore")}
            startOpen={inFold}
          >
            <div class="rz-kaufen-liste">{buy.others.map(store)}</div>
          </Disclosure>
        )}
      </div>
    </div>
  );
}
