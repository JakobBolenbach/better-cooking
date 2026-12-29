// The import state of a recipe on its page: the warning box with the reasons, and the steps the import added (ADR 0011).
import { useRef } from "preact/hooks";
import { firstAssumedStep } from "../assumptionState";
import { assumptionPlace } from "../assumptionView";
import { tr } from "../i18n";
import { shownError } from "../improveOffer";
import type { RecipeView } from "../types";
import { AssumptionActions, AssumptionLine, assumptionsText } from "./assumptionLine";
import { Icon } from "./icons";
import { importStateLabel } from "./shared";

export function ImportStatus({ r, onConfirm }: { r: RecipeView; onConfirm?: () => Promise<unknown> }) {
  // "That's right" removes the button that has the focus: the focus moves on to the note that says it is confirmed.
  const focusNext = useRef(false);
  const takeFocus = (el: HTMLElement | null) => {
    if (!el || !focusNext.current) return;
    focusNext.current = false;
    el.focus({ preventScroll: true });
  };
  const confirm =
    onConfirm &&
    (async () => {
      focusNext.current = true;
      const done = await onConfirm();
      if (done === false) focusNext.current = false;
    });
  const { warn, part } = assumptionPlace(r);
  const a = r.assumptions;
  const step = a && !a.confirmed ? firstAssumedStep(r.steps) : -1;
  // Not while an improvement runs or a proposal waits for a look: the proposal may replace the steps.
  const busy = !!r.improving || r.importState === "offen" || !!r.improvement || !!r.improveCard;
  // The reasons of others. The plugin's own sentence is not in it: the page says it from the markers as they are now.
  const reasons = shownError(r);
  return (
    <>
      {warn && (
        <div class="rz-hinweis rz-hinweis-warn">
          <Icon n="warnung" large={16} />
          <div class="rz-annahmen-inhalt">
            <span>
              {tr("importState", { state: importStateLabel(r.importState) })}
              {reasons ? `: ${reasons}` : ""}
            </span>
            {a && part === "warn" && (
              <>
                <span>{assumptionsText(a)}</span>
                <AssumptionActions busy={busy} onConfirm={confirm} step={step} />
              </>
            )}
          </div>
        </div>
      )}
      {a && part !== "warn" && part !== "none" && (
        <AssumptionLine
          a={a}
          quiet={part === "quiet"}
          busy={busy}
          onConfirm={confirm}
          step={step}
          confirmedRef={takeFocus}
        />
      )}
    </>
  );
}
