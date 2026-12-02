// Building blocks of the forms of the page "Stores & prices" (issue #238): a labelled text field with its hint or error, the buttons, the
// question before a store is removed, and the select for the source. Part of the UI from src/ui/storesPage.tsx (Preact).
import { CHAINS } from "../chains";
import { SOURCES } from "../storesCells";
import type { Key } from "../i18n";
import { tr } from "../i18n";

const SOURCE_LABEL: Record<(typeof SOURCES)[number], Key> = {
  manual: "priceSrcManual",
  receipt: "priceSrcReceipt",
  flyer: "priceSrcFlyer",
  "retailer page": "priceSrcRetailer",
};
const text = (e: Event) => (e.target as HTMLInputElement).value;

export function Field(p: {
  id: string;
  label: string;
  value: string;
  onInput: (v: string) => void;
  hint?: string;
  error?: string;
  mode?: "decimal" | "text";
  list?: string;
  autofocus?: boolean;
}) {
  const note = p.error ? `${p.id}-e` : p.hint ? `${p.id}-h` : undefined;
  return (
    <div class="rz-feld rz-la-feld">
      <label for={p.id} class="rz-feld-name">
        {p.label}
      </label>
      <input
        type="text"
        id={p.id}
        value={p.value}
        inputMode={p.mode}
        list={p.list}
        autocomplete="off"
        aria-invalid={p.error ? "true" : undefined}
        aria-describedby={note}
        ref={(el) => p.autofocus && el && !el.dataset.done && ((el.dataset.done = "1"), el.focus())}
        onInput={(e) => p.onInput(text(e))}
      />
      {p.error ? (
        <span id={`${p.id}-e`} class="rz-la-fehler" role="alert">
          {p.error}
        </span>
      ) : (
        p.hint && (
          <span id={`${p.id}-h`} class="rz-leise rz-la-hinweis">
            {p.hint}
          </span>
        )
      )}
    </div>
  );
}

export function Buttons(p: {
  saveLabel: string;
  busy: boolean;
  onCancel: () => void;
  remove?: { label: string; onClick: () => void };
}) {
  return (
    <div class="rz-la-knoepfe">
      <button type="submit" class="rz-knopf rz-knopf-haupt" disabled={p.busy}>
        {p.saveLabel}
      </button>
      <button type="button" class="rz-knopf" onClick={p.onCancel}>
        {tr("storeCancel")}
      </button>
      {p.remove && (
        <button type="button" class="rz-knopf rz-knopf-gefahr" disabled={p.busy} onClick={p.remove.onClick}>
          {p.remove.label}
        </button>
      )}
    </div>
  );
}

export function RemoveAsk(p: { text: string; busy: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <div class="rz-la-frage" role="alert">
      <p>{p.text}</p>
      <div class="rz-la-knoepfe">
        <button type="button" class="rz-knopf rz-knopf-gefahr" disabled={p.busy} onClick={p.onYes}>
          {tr("storeRemoveConfirm")}
        </button>
        <button type="button" class="rz-knopf" onClick={p.onNo}>
          {tr("storeCancel")}
        </button>
      </div>
    </div>
  );
}

/** The source select: the four sources, "not stated", and a source the note has in other words as it is. */
export function SourceSelect(p: { value: string; onChange: (v: string) => void }) {
  const sources = SOURCES.some((s) => s === p.value) || !p.value ? SOURCES : [...SOURCES, p.value];
  const label = (s: string) => (s in SOURCE_LABEL ? tr(SOURCE_LABEL[s as keyof typeof SOURCE_LABEL]) : s);
  return (
    <div class="rz-feld rz-la-feld">
      <label for="rz-pr-source" class="rz-feld-name">
        {tr("priceSource")}
      </label>
      <select id="rz-pr-source" value={p.value} onChange={(e) => p.onChange((e.target as HTMLSelectElement).value)}>
        <option value="">{tr("priceSourceNone")}</option>
        {sources.map((s) => (
          <option key={s} value={s}>
            {label(s)}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * The chain select of a store: none (prices by hand) and the chains that need no market (Aldi Nord) until "Find stores" can choose one; the
 * chain a store has already stays in the list whatever it is.
 */
export function ChainSelect(p: { value: string; onChange: (v: string) => void }) {
  const open = CHAINS.filter((c) => !c.needsMarket).map((c) => ({ id: c.id, name: c.name }));
  const known = CHAINS.find((c) => c.id === p.value);
  const shown =
    !p.value || open.some((c) => c.id === p.value) ? open : [...open, { id: p.value, name: known?.name ?? p.value }];
  return (
    <div class="rz-feld rz-la-feld">
      <label for="rz-la-kette" class="rz-feld-name">
        {tr("storeChain")}
      </label>
      <select id="rz-la-kette" value={p.value} onChange={(e) => p.onChange((e.target as HTMLSelectElement).value)}>
        <option value="">{tr("storeChainNone")}</option>
        {shown.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <span class="rz-leise rz-la-hinweis">{tr("storeChainHint")}</span>
    </div>
  );
}
