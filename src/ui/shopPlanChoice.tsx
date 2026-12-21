// Under the sentence of the plan (#690): why a store is in the plan because of a choice by hand, what that adds (way and price), one tap back to "Automatic" that names what it takes back, and one quiet
// fold for the store choices that do not take effect (their store cannot be used), by store with the cause. The texts come from src/shopPlanChoice.ts. Part of the UI from src/ui/shopPlanPage.tsx (Preact).
import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { tr } from "../i18n";
import { deadText, extraText, itemsName, reasonText, type ChoiceView, type DeadChoice } from "../shopPlanChoice";
import type { PlanView } from "../shopPlanView";
import type { StoresEdit } from "../storesEdit";
import { Disclosure } from "./disclosure";

/** The choices to take back: the item as the list names it and the store the page saw. */
type Pins = readonly { item: string; store: string }[];

export interface ChoiceWrites {
  /** Takes the choices back in one write; the plan is worked out again and the focus goes to the sentence. */
  undo: (pins: Pins) => void;
  /** Switches a chain on again (its stops set to "no" become "auto"). */
  switchOn: (chain: string) => void;
}

/**
 * The writes of the choice note: through the edit the page is given (the Stores note's service), none where the page cannot write. After a write the plan is drawn again and the focus goes to the
 * sentence of the head (the button that was tapped is gone), like after raising the maximum (#675); a write that changes nothing gives the wish up after a few seconds.
 */
export function useChoiceWrites(
  onEdit: ((edit: StoresEdit) => Promise<unknown>) | undefined,
  view: PlanView | null,
  root: RefObject<HTMLElement>,
): ChoiceWrites | undefined {
  const wish = useRef<{ view: PlanView | null; timer: number } | null>(null);
  useEffect(() => {
    const w = wish.current;
    if (!w || w.view === view) return;
    window.clearTimeout(w.timer);
    wish.current = null;
    root.current?.querySelector<HTMLElement>(".rz-sp-satz")?.focus();
  }, [view]);
  if (!onEdit) return undefined;
  const write = (edit: StoresEdit): void => {
    window.clearTimeout(wish.current?.timer);
    wish.current = { view, timer: window.setTimeout(() => (wish.current = null), 4000) };
    void Promise.resolve(onEdit(edit)).catch(() => (wish.current = null));
  };
  return {
    undo: (pins) => write({ kind: "pin", edit: { kind: "removeMany", pins: [...pins] } }),
    switchOn: (chain) => write({ kind: "chainOn", chain }),
  };
}

const pinsOf = (store: string, items: readonly { name: string }[]): Pins => items.map((i) => ({ item: i.name, store }));

/** The button that takes the choices of one store back and says which ones ("Knoblauch zurück auf Automatisch"). */
function UndoButton(p: { items: readonly { name: string }[]; onTap: () => void }) {
  return (
    <button type="button" class="rz-knopf" onClick={p.onTap}>
      {tr("shopChoiceUndoWhat", { what: itemsName(p.items) })}
    </button>
  );
}

/** One store whose choices do not take effect: the text with its cause and a "⋯" menu with the actions (design guide: no text buttons repeated per row). */
function DeadRow({ d, writes }: { d: DeadChoice; writes: ChoiceWrites | undefined }) {
  return (
    <li class="rz-sp-grund-zeile">
      <span>{deadText(d)}</span>
      {writes && (
        <details class="rz-sp-grund-menue">
          <summary
            class="rz-knopf"
            aria-label={tr("shopChoiceDeadMenu", { store: d.store })}
            title={tr("shopChoiceDeadMenu", { store: d.store })}
          >
            ⋯
          </summary>
          <div class="rz-holen-menue">
            {d.cause === "off" && d.chain && (
              <button type="button" class="rz-knopf" onClick={() => writes.switchOn(d.chain as string)}>
                {tr("shopChoiceDeadOn", { store: d.store })}
              </button>
            )}
            <UndoButton items={d.items} onTap={() => writes.undo(pinsOf(d.store, d.items))} />
          </div>
        </details>
      )}
    </li>
  );
}

/** The reasons and, folded, the store choices that do not take effect; nothing without them. `writes` is unset where the page cannot write (no buttons then). */
export function ChoiceNote({ choice, writes }: { choice: ChoiceView | undefined; writes: ChoiceWrites | undefined }) {
  if (!choice) return null;
  const several = choice.reasons.length > 1;
  const { extra, ineffective } = choice;
  const dead = ineffective.reduce((n, d) => n + d.items.length, 0);
  const label = dead === 1 ? tr("shopChoiceDeadOne") : tr("shopChoiceDeadMany", { n: dead });
  return (
    <>
      {choice.reasons.length > 0 && (
        <div class="rz-sp-grund">
          {choice.reasons.map((r) => (
            <div key={r.store} class="rz-sp-grund-zeile">
              <p>
                {reasonText(r)}
                {extra && !several ? ` ${extraText(extra, false)}` : ""}
              </p>
              {writes && <UndoButton items={r.items} onTap={() => writes.undo(pinsOf(r.store, r.items))} />}
            </div>
          ))}
          {extra && several && <p class="rz-leise">{extraText(extra, true)}</p>}
        </div>
      )}
      {dead > 0 && (
        <Disclosure class="rz-sp-grund-tot" closedLabel={label} openLabel={label}>
          <ul class="rz-sp-grund-liste">
            {ineffective.map((d) => (
              <DeadRow key={d.store} d={d} writes={writes} />
            ))}
          </ul>
        </Disclosure>
      )}
    </>
  );
}
