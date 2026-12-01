// The assumed steps on the recipe page (ADR 0011): in the warning box of the import state, the sentence "n of m steps are
// assumptions" and the button "Assumptions are right"; once confirmed, a quiet note. The markers stay in the steps.
import { useState } from "preact/hooks";
import type { RecipeView } from "../types";
import { tr } from "../i18n";

type Assumptions = NonNullable<RecipeView["assumptions"]>;

/** The sentence about the assumed steps, from the markers of the note as they are now. */
export const assumptionsText = (a: Assumptions): string => tr("assumptionsLine", { n: a.assumed, m: a.total });

/** The button. It waits while an improvement runs or waits for a look (and says so), and while the write is on its way. */
export function AssumptionButton(p: {
  busy: boolean;
  /** Writes; resolves when done. */
  onConfirm?: () => void | Promise<unknown>;
}) {
  const [writing, setWriting] = useState(false);
  if (!p.onConfirm) return null;
  const confirm = p.onConfirm;
  const click = async () => {
    setWriting(true);
    try {
      await confirm();
    } finally {
      setWriting(false);
    }
  };
  return (
    <>
      <button type="button" class="rz-knopf rz-knopf-klein" disabled={p.busy || writing} onClick={() => void click()}>
        {tr("assumptionsConfirm")}
      </button>
      {p.busy && <span class="rz-leise"> {tr("assumptionsWaiting")}</span>}
    </>
  );
}

/** Pending assumptions without the box of the import state around them (a note that says "fertig" meanwhile), or the quiet note once confirmed. */
export function AssumptionLine(p: { a: Assumptions; busy: boolean; onConfirm?: () => void | Promise<unknown> }) {
  const { a } = p;
  if (a.confirmed) return <p class="rz-leise rz-annahmen">{tr("assumptionsConfirmed")}</p>;
  return (
    <p class="rz-leise rz-annahmen">
      {assumptionsText(a)} {a.others ? `${tr("assumptionsOthers")} ` : ""}
      <AssumptionButton busy={p.busy} onConfirm={p.onConfirm} />
    </p>
  );
}
