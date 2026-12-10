// One field of the head of the review (store, date, time, total): the same style for all four, and for the time a button that clears it. The value of a
// date or time picker follows the receipt, but only when the receipt changed it and never while the user is in the field, so a date typed digit by digit
// ("0002" on the way to "2026") or a half typed picker is not written over. Part of the UI from src/ui/receiptHead.tsx.
import { useEffect, useRef } from "preact/hooks";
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
  /** What the field now holds; `half` is true while a picker is half typed (it then holds "" and the old value stays). */
  onEdit: (value: string, half: boolean) => void;
}) {
  const kind = p.kind ?? "text";
  const input = useRef<HTMLInputElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const shown = useRef(p.value);
  useEffect(() => {
    const el = input.current;
    if (!el || shown.current === p.value) return;
    shown.current = p.value;
    if (kind !== "text" && el.value !== p.value && !el.validity.badInput && el.ownerDocument.activeElement !== el)
      el.value = p.value;
  });
  const take = (el: HTMLInputElement) => p.onEdit(el.value, kind !== "text" && el.validity.badInput);
  return (
    <div class="rz-bon-zelle-reihe" ref={row} role="group" aria-label={p.label} tabIndex={-1}>
      <label class="rz-feld rz-bon-zelle">
        <span class="rz-feld-name">{p.label}</span>
        <input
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
              // A half typed picker keeps its segments until the value is set. The focus must not go into the input: on a phone that opens the
              // native picker, which writes a time back when it closes. The button goes, so the row (named by the label) takes the focus.
              el.value = "";
              row.current?.focus({ preventScroll: true });
            }
            shown.current = "";
            p.onEdit("", false);
          }}
        >
          <Icon n="x" large={16} />
        </button>
      )}
    </div>
  );
}
