// Parts of the meal plan page (issue #65) around the days: the week header, the bar for putting a removed entry back,
// and the foot with the actions for the shown days.
import { shortDate } from "../mealPlan";
import { Icon } from "./icons";
import { Stepper } from "./stepper";
import type { PlanUndo } from "./pages";
import { tr } from "../i18n";

export function WeekHead(p: {
  week: string[];
  current: boolean;
  onShift: (weeks: number) => void;
  onToday: () => void;
}) {
  return (
    <Stepper
      value={`${shortDate(p.week[0])} – ${shortDate(p.week[6])}`}
      prevLabel={tr("planPrevWeek")}
      nextLabel={tr("planNextWeek")}
      onPrev={() => p.onShift(-1)}
      onNext={() => p.onShift(1)}
      live
    >
      {!p.current && (
        <button type="button" class="rz-chip rz-plan-heute" onClick={p.onToday}>
          {tr("planThisWeek")}
        </button>
      )}
    </Stepper>
  );
}

/** Stays until the next action (or Esc); no announcement of its own, the edit already announced the removal. */
export function UndoBar(p: { undo: PlanUndo; onUndo: () => void }) {
  return (
    <div class="rz-plan-rueckgaengig" data-key="undo">
      <span>{tr("planRemovedUndo", { title: p.undo.title })}</span>
      <button
        type="button"
        class="rz-knopf rz-knopf-klein"
        aria-label={tr("planUndoFor", { title: p.undo.title })}
        onClick={p.onUndo}
      >
        {tr("planUndo")}
      </button>
    </div>
  );
}

export function PlanFoot(p: { nextSeven: boolean; onShopping: () => void; onExport: () => void }) {
  return (
    <div class="rz-plan-fuss">
      <button type="button" class="rz-knopf rz-knopf-haupt" onClick={p.onShopping}>
        <Icon n="wagen" large={18} />
        {tr(p.nextSeven ? "planShopNext" : "planShopDays")}
      </button>
      <button type="button" class="rz-knopf rz-knopf-klein" onClick={p.onExport}>
        <Icon n="kalender" large={15} />
        {tr("planExportButton")}
      </button>
    </div>
  );
}
