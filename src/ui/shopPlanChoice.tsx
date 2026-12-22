// Under the sentence of the plan (#690): why a store is in the plan because of a choice by hand, what that changes (way and the number on top), one tap back to "Automatic" that names what it takes back,
// and one quiet fold for the store choices that do not take effect (their store cannot be used), by store with the cause. The texts come from src/shopPlanChoice.ts. Part of the UI from
// src/ui/shopPlanPage.tsx (Preact).
import { tr } from "../i18n";
import { deadText, extraText, itemsName, reasonText, type ChoiceView } from "../shopPlanChoice";
import type { StoresEdit } from "../storesEdit";
import { Disclosure } from "./disclosure";
import type { FindFocus } from "./buyAt";

/** The choices to take back: the item as the list names it and the store the page saw. */
type Pins = readonly { item: string; store: string }[];

/** The head sentence of the plan: where the focus goes once the plan is drawn again (the button that was tapped is gone). */
const sentence: FindFocus = (doc) => doc.querySelector<HTMLElement>(".rz-sp-satz");

/**
 * The write of the choice note: through the edit the page is given (the Stores note's service), none where the page cannot write. All choices of one button go in one write, so the plan is worked
 * out once; the focus follows through the page's `useMovedFocus`, like after raising the maximum (#675).
 */
export function choiceUndo(
  onEdit: ((edit: StoresEdit) => Promise<unknown>) | undefined,
  remember: (find: FindFocus) => void,
): ((pins: Pins) => void) | undefined {
  return (
    onEdit &&
    ((pins) => {
      remember(sentence);
      void onEdit({ kind: "pin", edit: { kind: "removeMany", pins: [...pins] } });
    })
  );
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

/**
 * The reasons and, folded, the store choices that do not take effect; nothing without them. `undo` is unset where the page cannot write (no buttons then). Each row has the one action
 * "back to Automatic" as a single text button (the design guide allows one; two or more would be a "..." menu).
 */
export function ChoiceNote({ choice, undo }: { choice: ChoiceView | undefined; undo: ReturnType<typeof choiceUndo> }) {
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
              {undo && <UndoButton items={r.items} onTap={() => undo(pinsOf(r.store, r.items))} />}
            </div>
          ))}
          {extra && several && <p class="rz-leise">{extraText(extra, true)}</p>}
        </div>
      )}
      {dead > 0 && (
        <Disclosure class="rz-sp-grund-tot" closedLabel={label} openLabel={label}>
          <ul class="rz-sp-grund-liste">
            {ineffective.map((d) => (
              <li key={d.store} class="rz-sp-grund-zeile">
                <span>{deadText(d)}</span>
                {undo && <UndoButton items={d.items} onTap={() => undo(pinsOf(d.store, d.items))} />}
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </>
  );
}
