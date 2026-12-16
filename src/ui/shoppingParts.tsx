// Building blocks of the shopping list page (issue #64): field for own items, the list rows and the "Done" part. Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import type { ComponentChildren } from "preact";
import { rowKey, type ShoppingRow, type ShoppingView } from "../shoppingEdit";
import type { ShoppingSort } from "../shoppingSort";
import { StoreRows } from "./shoppingByStore";
import type { ByStore, StoreItem } from "../shoppingByStore";
import type { ShoppingUi } from "./shoppingUi";
import { Icon } from "./icons";
import { SectionRows, SortSwitch } from "./shoppingAisles";
import { tr } from "../i18n";

export function AddField(p: { draft: string; onDraft: (s: string) => void; onSubmit: () => void }) {
  return (
    <form
      class="rz-ek-neu"
      onSubmit={(e) => {
        e.preventDefault();
        if (p.draft.trim()) p.onSubmit();
      }}
    >
      <label class="rz-ek-feld">
        <span class="rz-sr">{tr("shoppingAddLabel")}</span>
        <input
          type="text"
          enterkeyhint="enter"
          autocomplete="off"
          autocapitalize="sentences"
          placeholder={tr("shoppingAddPlaceholder")}
          value={p.draft}
          onInput={(e) => p.onDraft((e.target as HTMLInputElement).value)}
        />
      </label>
      <button type="submit" class="rz-rund" aria-label={tr("shoppingAddButton")} disabled={!p.draft.trim()}>
        <Icon n="plus" large={22} />
      </button>
    </form>
  );
}

export function EmptyState() {
  return (
    <div class="rz-leer rz-ek-leer">
      <span class="rz-leer-icon">
        <Icon n="wagen" large={30} />
      </span>
      <span class="rz-leer-titel">{tr("shoppingEmptyTitle")}</span>
      <p>{tr("shoppingEmptyHint")}</p>
    </div>
  );
}

export function DoneSection(p: {
  rows: ShoppingRow[];
  open: boolean;
  onToggle: () => void;
  /** Left out while a recipe filter is on: it would remove lines that are not shown (#248). */
  onClear?: () => void;
  row: (r: ShoppingRow) => preact.JSX.Element;
}) {
  return (
    <section class="rz-ek-gruppe rz-ek-erledigt">
      <div class="rz-ek-erledigt-kopf">
        <button type="button" class="rz-ek-erledigt-knopf" aria-expanded={p.open} onClick={p.onToggle}>
          <Icon n="unten" large={18} className={p.open ? "auf" : ""} />
          {tr("shoppingDone", { n: p.rows.length })}
        </button>
        {p.onClear && (
          <button type="button" class="rz-knopf rz-knopf-klein" onClick={p.onClear}>
            <Icon n="papierkorb" large={15} />
            {tr("shoppingClearDone")}
          </button>
        )}
      </div>
      {p.open && <ul class="rz-ek-liste">{p.rows.map(p.row)}</ul>}
    </section>
  );
}

export function Row(p: {
  r: ShoppingRow;
  open: boolean;
  onOpen: () => void;
  onCheck: () => void;
  onRemove: () => void;
  /** The price of the plan at the right of the row (the list by store). */
  price?: ComponentChildren;
  /** The planner's item the row is part of (the list by store): how the page finds the row again after the plan was drawn anew. */
  item?: number;
}) {
  const { r } = p;
  const label = [r.amount, r.name].filter(Boolean).join(" ");
  return (
    <li
      class={`rz-ek-zeile${r.checked ? " erledigt" : ""}${p.open ? " offen" : ""}`}
      data-key={rowKey(r)}
      data-item={p.item}
    >
      <div class="rz-ek-kopf">
        <button
          type="button"
          role="checkbox"
          aria-checked={r.checked}
          aria-label={label}
          class="rz-ek-haken"
          onClick={p.onCheck}
        >
          <span class="rz-ek-kasten">
            <Icon n="haken" large={18} />
          </span>
        </button>
        <button type="button" class="rz-ek-text" aria-expanded={p.open} onClick={p.onOpen}>
          {r.amount && <b class="rz-ek-menge">{r.amount}</b>}
          <span class="rz-ek-name">{r.name}</span>
        </button>
        {p.price}
      </div>
      {p.open && (
        <div class="rz-ek-detail">
          <div class="rz-ek-quellen">
            <span class="rz-ek-fuer">{tr("shoppingNeededFor")}</span>
            {r.sources.length ? (
              <ul>
                {r.sources.map((s) => (
                  <li key={s.recipe}>
                    {s.recipe}
                    {s.amount && (
                      <>
                        {" "}
                        <b>{s.amount}</b>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <span class="rz-leise">{tr("shoppingOwnItem")}</span>
            )}
          </div>
          {r.notes.length > 0 && (
            <ul class="rz-ek-notizen">
              {r.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
          <button type="button" class="rz-knopf rz-knopf-klein" onClick={p.onRemove}>
            <Icon n="papierkorb" large={15} />
            {tr("shoppingRemoveItem")}
          </button>
        </div>
      )}
    </li>
  );
}

/** Open items by store, the "all done" note, the empty state and the done part. */
export function ShoppingList(p: {
  view: ShoppingView;
  ui: ShoppingUi;
  /** The recipe whose lines are shown alone. */
  filter: string | null;
  showDone: boolean;
  onShowDone: (open: boolean) => void;
  onCheck: (r: ShoppingRow) => void;
  onRemove: (r: ShoppingRow) => void;
  onClear: () => void;
  /** The order of the open rows (the remembered one, or the category view where "by store" has no plan to show). */
  sort: ShoppingSort;
  /** Whether "by store" is offered (a plan can be shown). */
  storeSort: boolean;
  /** The open rows by store of the plan; set only while the sort is "by store". */
  byStore: ByStore | null;
  onPrice: (store: string, item: StoreItem) => void;
}) {
  const { view, ui } = p;
  const priced = (r: ShoppingRow, price?: ComponentChildren, item?: number) => (
    <Row
      price={price}
      item={item}
      key={rowKey(r)}
      r={r}
      open={ui.openRow === rowKey(r)}
      onOpen={() => ui.setOpenRow(ui.openRow === rowKey(r) ? null : rowKey(r))}
      onCheck={() => p.onCheck(r)}
      onRemove={() => p.onRemove(r)}
    />
  );
  // Without the price: what `map` passes as a second argument must never land in its place.
  const row = (r: ShoppingRow) => priced(r);
  const empty = view.open === 0 && view.done.length === 0;
  return (
    <div>
      {empty && <EmptyState />}
      {!empty && view.open === 0 && (
        <p class="rz-ek-fertig">
          <Icon n="haken" large={18} />
          {p.filter === null ? tr("shoppingAllDone") : tr("shoppingRecipeDone", { recipe: p.filter })}
        </p>
      )}
      {view.open > 0 && <SortSwitch sort={p.sort} onChange={ui.setSort} withStore={p.storeSort} />}
      {p.byStore && <StoreRows by={p.byStore} row={priced} onPrice={p.onPrice} />}
      {!p.byStore &&
        view.groups.map((g) => {
          // Items above the first heading of the note have no section heading of their own (#266).
          const titled = g.name !== undefined;
          return (
            <section key={g.name ?? ""} class="rz-ek-gruppe">
              {titled && <h2 class="rz-raster-titel">{g.name}</h2>}
              <SectionRows rows={g.rows} sort={p.sort} level={titled ? "h3" : "h2"} row={row} />
            </section>
          );
        })}
      {view.done.length > 0 && (
        <DoneSection
          rows={view.done}
          open={p.showDone}
          onToggle={() => p.onShowDone(!p.showDone)}
          onClear={p.filter !== null ? undefined : p.onClear}
          row={row}
        />
      )}
    </div>
  );
}
