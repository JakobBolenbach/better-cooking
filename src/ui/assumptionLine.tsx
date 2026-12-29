// The steps the import added (assumed steps, ADR 0011) on the recipe page: a calm box with the sentence "The import
// added n of m steps", "Show" (to the first marked step) and "That's right" (confirms); once confirmed, a quiet note.
// The markers stay in the steps. With other reasons for a partial import the sentence and the buttons sit in that
// warning box instead (src/ui/recipeHero.tsx).
import { useState } from "preact/hooks";
import type { RecipeView } from "../types";
import { tr } from "../i18n";
import { Icon } from "./icons";

type Assumptions = NonNullable<RecipeView["assumptions"]>;

/** The sentence about the added steps, from the markers of the note as they are now. */
export const assumptionsText = (a: Assumptions): string =>
  tr(a.assumed === 1 ? "assumptionsLineOne" : "assumptionsLine", { n: a.assumed, m: a.total });

/** Scrolls the recipe page to its step `index` and moves the focus there; the step is focusable only while it has it. */
function showStep(from: HTMLElement, index: number) {
  const step = from.closest(".rz-detail")?.querySelectorAll<HTMLElement>(".rz-schritte > .rz-schritt")[index];
  if (!step) return;
  step.tabIndex = -1;
  step.addEventListener("blur", () => step.removeAttribute("tabindex"), { once: true });
  step.focus({ preventScroll: true });
  step.scrollIntoView({ block: "start" });
}

interface Actions {
  busy: boolean;
  /** Writes; resolves when done. Unset where the host cannot write. */
  onConfirm?: () => void | Promise<unknown>;
  /** The first marked step (`firstAssumedStep`); -1 or unset: no "Show". */
  step?: number;
}

/** "Show" and "That's right". The second waits while an improvement runs or waits for a look (and says so), and while the write is on its way. */
export function AssumptionActions(p: Actions) {
  const [writing, setWriting] = useState(false);
  const confirm = p.onConfirm;
  const step = p.step ?? -1;
  const click = async () => {
    setWriting(true);
    try {
      await confirm!();
    } finally {
      setWriting(false);
    }
  };
  return (
    <span class="rz-annahmen-knoepfe">
      {step >= 0 && (
        <button
          type="button"
          class="rz-knopf rz-knopf-klein"
          aria-label={tr("assumptionsShowName")}
          onClick={(e) => showStep(e.currentTarget, step)}
        >
          {tr("assumptionsShow")}
        </button>
      )}
      {confirm && (
        <button
          type="button"
          class="rz-knopf rz-knopf-klein"
          aria-label={tr("assumptionsConfirmName")}
          disabled={p.busy || writing}
          onClick={() => void click()}
        >
          {tr("assumptionsConfirm")}
        </button>
      )}
      {confirm && p.busy && <span class="rz-leise">{tr("assumptionsWaiting")}</span>}
    </span>
  );
}

/** The calm box while the added steps wait for a look, or the quiet note once confirmed. */
export function AssumptionLine(p: Actions & { a: Assumptions }) {
  const { a } = p;
  if (a.confirmed) return <p class="rz-leise rz-annahmen">{tr("assumptionsConfirmed")}</p>;
  return (
    <div class="rz-hinweis rz-annahmen">
      <Icon n="funken" large={16} />
      <div class="rz-annahmen-inhalt">
        <span>
          {assumptionsText(a)}
          {a.others ? ` ${tr("assumptionsOthers")}` : ""}
        </span>
        <AssumptionActions busy={p.busy} onConfirm={p.onConfirm} step={p.step} />
      </div>
    </div>
  );
}
