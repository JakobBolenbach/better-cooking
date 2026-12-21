// Under the sentence of the plan (#690): why a store is in the plan because of a choice by hand, what that costs in way, one tap back to "Automatic", and the choices by hand that do not take
// effect (their store cannot be used). The texts come from src/shopPlanChoice.ts. Part of the UI from src/ui/shopPlanPage.tsx (Preact).
import { tr } from "../i18n";
import { deadText, extraText, reasonText, type ChoiceView } from "../shopPlanChoice";

type Undo = ((choices: readonly { item: string; store: string }[]) => void) | undefined;

function UndoButton(p: { what: string; onTap: () => void }) {
  return (
    <button
      type="button"
      class="rz-knopf rz-knopf-klein rz-sp-grund-zurueck"
      aria-label={tr("shopChoiceUndoLabel", { what: p.what })}
      onClick={p.onTap}
    >
      {tr("shopChoiceUndo")}
    </button>
  );
}

/** The reasons and the choices that do not take effect; nothing without them. `undo` is unset where the page cannot write (no button then). */
export function ChoiceNote({ choice, undo }: { choice: ChoiceView | undefined; undo: Undo }) {
  if (!choice) return null;
  const several = choice.reasons.length > 1;
  const { extra, ineffective } = choice;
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
              {undo && (
                <UndoButton what={r.store} onTap={() => undo(r.items.map((i) => ({ item: i.name, store: r.store })))} />
              )}
            </div>
          ))}
          {extra && several && <p class="rz-leise">{extraText(extra, true)}</p>}
        </div>
      )}
      {ineffective.length > 0 && (
        <div class="rz-sp-grund rz-sp-grund-tot">
          <p>{tr("shopChoiceDeadTitle")}</p>
          <ul class="rz-sp-grund-liste">
            {ineffective.map((d) => (
              <li key={d.item} class="rz-sp-grund-zeile">
                <span>{deadText(d)}</span>
                {undo && <UndoButton what={deadText(d)} onTap={() => undo([{ item: d.name, store: d.store }])} />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
