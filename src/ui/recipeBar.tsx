// The recipe chips at the top of the shopping list page: a chip shows only that recipe's lines (#248), its own X asks
// whether to remove the recipe's items, and a note says what is shown. Part of the UI from src/ui/App.tsx (Preact).
import { useEffect, useRef } from "preact/hooks";
import { Icon } from "./icons";
import { tr } from "../i18n";

function RecipeChip(p: { name: string; filtered: boolean; asking: boolean; onFilter: () => void; onAsk: () => void }) {
  return (
    <li class="rz-ek-rezept">
      <button
        type="button"
        class={`rz-chip rz-ek-chip${p.filtered ? " an" : ""}`}
        aria-pressed={p.filtered}
        data-chip={p.name}
        title={p.name}
        onClick={p.onFilter}
      >
        {p.name}
      </button>
      <button
        type="button"
        class={`rz-ek-weg${p.asking ? " an" : ""}`}
        aria-label={tr("shoppingRemoveRecipeLabel", { recipe: p.name })}
        aria-expanded={p.asking}
        aria-controls="rz-ek-frage"
        data-recipe={p.name}
        onClick={p.onAsk}
      >
        <Icon n="x" large={14} />
      </button>
    </li>
  );
}

/** What is shown, and the way back; it stays when the recipe has no chip any more (only done lines left). */
function FilterNote(p: { recipe: string; onShowAll: () => void }) {
  return (
    <p class="rz-ek-filter">
      <span>{tr("shoppingFilterOnly", { recipe: p.recipe })}</span>
      <button type="button" class="rz-knopf rz-knopf-klein" onClick={p.onShowAll}>
        {tr("shoppingShowAll")}
      </button>
    </p>
  );
}

const RemoveQuestion = (p: {
  recipe: string;
  onRemove: () => void;
  onCancel: () => void;
  box: { current: HTMLDivElement | null };
}) => (
  <div class="rz-ek-frage" id="rz-ek-frage" role="group" tabIndex={-1} ref={p.box}>
    <p>{tr("shoppingRemoveRecipeAsk", { recipe: p.recipe })}</p>
    <div class="rz-ek-frage-knoepfe">
      <button type="button" class="rz-knopf rz-knopf-haupt rz-knopf-klein" onClick={p.onRemove}>
        {tr("shoppingRemove")}
      </button>
      <button type="button" class="rz-knopf rz-knopf-klein" onClick={p.onCancel}>
        {tr("cancel")}
      </button>
    </div>
  </div>
);

/** Where the focus goes: into the question when it opens, back to its X when it closes, and after "Show all" to the chip that was pressed (the page title when that chip is gone). */
function useBarFocus(ask: string | null, filter: string | null) {
  const askRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const was = useRef<string | null>(null);
  const back = useRef<string | null>(null);
  const find = (attr: "recipe" | "chip", name: string) =>
    Array.from(barRef.current?.querySelectorAll<HTMLElement>(`[data-${attr}]`) ?? []).find(
      (c) => c.dataset[attr] === name,
    );
  useEffect(() => {
    if (ask) askRef.current?.focus({ preventScroll: false });
    // Cancelled or closed with Esc: back to the X it came from (after removing, the page takes the focus).
    else if (was.current) find("recipe", was.current)?.focus({ preventScroll: true });
    was.current = ask;
  }, [ask]);
  useEffect(() => {
    const to = filter === null && back.current ? find("chip", back.current) : null;
    if (filter === null && back.current)
      (to ?? barRef.current?.closest(".rz-einkauf")?.querySelector<HTMLElement>("h1"))?.focus({ preventScroll: true });
    back.current = null;
  }, [filter]);
  return { askRef, barRef, markShowAll: () => (back.current = filter) };
}

export function RecipeBar(p: {
  recipes: string[];
  /** The recipe whose lines are shown alone, null for all. */
  filter: string | null;
  onFilter: (recipe: string | null) => void;
  ask: string | null;
  onAsk: (recipe: string | null) => void;
  onRemove: (recipe: string) => void;
}) {
  const { askRef, barRef, markShowAll } = useBarFocus(p.ask, p.filter);
  return (
    <div class="rz-ek-oben" ref={barRef}>
      {p.recipes.length > 0 && (
        <div class="rz-ek-rezepte" role="group" aria-label={tr("shoppingFilterGroup")}>
          <span class="rz-ek-fuer">{tr("shoppingFor")}</span>
          <ul class="rz-ek-chips">
            {p.recipes.map((name) => (
              <RecipeChip
                key={name}
                name={name}
                filtered={p.filter === name}
                asking={p.ask === name}
                onFilter={() => p.onFilter(p.filter === name ? null : name)}
                onAsk={() => p.onAsk(p.ask === name ? null : name)}
              />
            ))}
          </ul>
        </div>
      )}
      {p.filter !== null && (
        <FilterNote
          recipe={p.filter}
          onShowAll={() => {
            markShowAll();
            p.onFilter(null);
          }}
        />
      )}
      {p.ask && (
        <RemoveQuestion
          recipe={p.ask}
          box={askRef}
          onRemove={() => p.onRemove(p.ask as string)}
          onCancel={() => p.onAsk(null)}
        />
      )}
    </div>
  );
}
