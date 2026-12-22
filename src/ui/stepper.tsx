// "‹ value ›": back and forward around a value, shared by the week of the meal plan and the year of the purchase history.
// An arrow at the end of the range is not `disabled` (a disabled button drops the focus); it says `aria-disabled` and does nothing.
import { Icon } from "./icons";

export function Stepper(p: {
  value: string;
  prevLabel: string;
  nextLabel: string;
  onPrev: () => void;
  onNext: () => void;
  prevOff?: boolean;
  nextOff?: boolean;
  /** The id of a line that explains the arrow at the end of the range (read after its label). */
  nextDescribedBy?: string;
  /** The value is announced when it changes (only where no other live region says it). */
  live?: boolean;
  /** Something after the arrows, such as the chip "This week". */
  children?: preact.ComponentChildren;
}) {
  return (
    <div class="rz-vorzurueck">
      <button
        type="button"
        class="rz-symbol"
        aria-label={p.prevLabel}
        aria-disabled={p.prevOff ? "true" : undefined}
        onClick={() => !p.prevOff && p.onPrev()}
      >
        <Icon n="links" large={22} />
      </button>
      <span class="rz-vorzurueck-wert" aria-live={p.live ? "polite" : undefined}>
        {p.value}
      </span>
      <button
        type="button"
        class="rz-symbol"
        aria-label={p.nextLabel}
        aria-disabled={p.nextOff ? "true" : undefined}
        aria-describedby={p.nextDescribedBy}
        onClick={() => !p.nextOff && p.onNext()}
      >
        <Icon n="rechts" large={22} />
      </button>
      {p.children}
    </div>
  );
}
