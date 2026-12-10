// One field of the head of the review (store, date, time, total): the same style for all four, and for the time a button that clears it. The value of a
// date or time picker follows the receipt, but only when the receipt changed it and never while the user is in the field, so a date typed digit by digit
// ("0002" on the way to "2026") or a half typed picker is not written over. Part of the UI from src/ui/receiptHead.tsx.
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { Icon } from "./icons";

export function HeadField(p: {
  label: string;
  value: string;
  kind?: "text" | "date" | "time";
  mode?: "decimal";
  list?: string;
  bad?: boolean;
  min?: string;
  max?: string;
  /** The accessible name of the clear button; with it a filled field has the button. */
  clear?: string;
  /** The polite status line said after the clear button removed the value. */
  cleared?: string;
  /** What the field now holds; `half` is true while a picker is half typed (it then holds "" and the old value stays). */
  onEdit: (value: string, half: boolean) => void;
}) {
  const kind = p.kind ?? "text";
  const input = useRef<HTMLInputElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const nameId = useId();
  // The input that was cleared: a change or input that comes from it late (a picker that was open) is not an edit. The input is also replaced (key).
  const gone = useRef<HTMLInputElement | null>(null);
  const [round, setRound] = useState(0);
  const [said, setSaid] = useState("");
  const shown = useRef(p.value);
  useEffect(() => {
    const el = input.current;
    if (!el || shown.current === p.value) return;
    shown.current = p.value;
    if (kind !== "text" && el.value !== p.value && !el.validity.badInput && el.ownerDocument.activeElement !== el)
      el.value = p.value;
  });
  const take = (el: HTMLInputElement) =>
    el !== gone.current && p.onEdit(el.value, kind !== "text" && el.validity.badInput);
  return (
    <div
      class="rz-bon-zelle-reihe"
      ref={row}
      {...(p.clear ? { role: "group", "aria-labelledby": nameId, tabIndex: -1 } : {})}
    >
      <label class="rz-feld rz-bon-zelle">
        <span class="rz-feld-name" id={nameId}>
          {p.label}
        </span>
        <input
          key={round}
          ref={input}
          type={kind}
          inputMode={p.mode}
          list={p.list}
          class={p.bad ? "rz-bon-falsch" : undefined}
          defaultValue={p.value}
          min={p.min}
          max={p.max}
          onInput={(e) => take(e.currentTarget)}
          onChange={(e) => kind !== "text" && take(e.currentTarget)}
        />
      </label>
      {p.clear && p.value !== "" && (
        <button
          type="button"
          class="rz-symbol rz-bon-leeren"
          aria-label={p.clear}
          title={p.clear}
          onClick={() => {
            const el = input.current;
            if (el) {
              // On a phone a tap on a button leaves the input focused with its picker open, and closing the picker commits its wheel and fires a change.
              // So the input is marked as gone, blurred first, and replaced by a new one: nothing from the old picker reaches the new input. The focus
              // goes to the row, never into an input (that opens the picker); the button goes, so the row (named by the label) takes it.
              gone.current = el;
              if (el.ownerDocument.activeElement === el) el.blur();
              el.value = "";
            }
            setRound((n) => n + 1);
            shown.current = "";
            p.onEdit("", false);
            row.current?.focus({ preventScroll: true });
            setSaid(p.cleared ?? "");
          }}
        >
          <Icon n="x" large={16} />
        </button>
      )}
      {said && (
        <span class="rz-sr" role="status" aria-live="polite">
          {said}
        </span>
      )}
    </div>
  );
}
