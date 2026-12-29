// The steps the import added (assumed steps, ADR 0011) on the recipe page: the sentence "The import added n of m steps",
// "Show" (to the first marked step) and "That's right" (confirms), in a calm box or as a quiet line; once confirmed, a
// quiet note. The markers stay in the steps. Which of these shows is decided in src/assumptionView.ts.
import { useState } from "preact/hooks";
import type { RecipeView } from "../types";
import { tr } from "../i18n";
import { Icon } from "./icons";

type Assumptions = NonNullable<RecipeView["assumptions"]>;

/** The sentence about the added steps, from the markers of the note as they are now. */
export const assumptionsText = (a: Assumptions): string =>
  tr(a.assumed === 1 ? "assumptionsLineOne" : "assumptionsLine", { n: a.assumed, m: a.total });

/**
 * Scrolls the recipe page to its step `index` and moves the focus there. The step is focusable only while it has the
 * focus; the next tap or click anywhere takes it away, so the ring does not stay on a phone.
 */
function showStep(from: HTMLElement, index: number) {
  const step = from.closest(".rz-detail")?.querySelector<HTMLElement>(`.rz-schritt[data-schritt="${index}"]`);
  if (!step) return;
  const doc = step.ownerDocument;
  const leave = () => step.blur();
  const left = () => {
    step.removeAttribute("tabindex");
    doc.removeEventListener("pointerdown", leave, true);
  };
  step.tabIndex = -1;
  step.addEventListener("blur", left, { once: true });
  step.focus({ preventScroll: true });
  step.scrollIntoView({ block: "start" });
  doc.addEventListener("pointerdown", leave, true);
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

/** The calm box or, beside another box, the quiet line while the added steps wait for a look; the note once confirmed. */
export function AssumptionLine(
  p: Actions & { a: Assumptions; quiet?: boolean; confirmedRef?: (el: HTMLElement | null) => void },
) {
  const { a } = p;
  if (a.confirmed)
    return (
      <p class="rz-leise rz-annahmen" tabIndex={-1} ref={p.confirmedRef}>
        {tr("assumptionsConfirmed")}
      </p>
    );
  return (
    <div class={p.quiet ? "rz-leise rz-annahmen" : "rz-hinweis rz-annahmen"}>
      {!p.quiet && <Icon n="funken" large={16} />}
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
