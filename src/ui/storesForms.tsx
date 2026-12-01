// The two forms of the page "Stores & prices" (issue #238): one store (name, place, distance) and one price book row (a field per column,
// source, app only). Each checks what it can before it saves and says what is wrong at the field; the note is only written with
// readable values (src/storesEdit.ts checks again). Plain fields, one column on a phone, Enter saves, Esc is a layer of the App.
import { useState } from "preact/hooks";
import { SOURCES, parseKm } from "../storesCells";
import type { PriceFields } from "../storesCells";
import { amountUnreadable, priceProblems, reservedStoreName, type PriceProblem } from "../storesEdit";
import type { StoreValues } from "./storesUi";
import type { StoreInfo } from "../storesNote";
import { storeId } from "../storesNote";
import type { Key } from "../i18n";
import { tr } from "../i18n";

const SOURCE_LABEL: Record<(typeof SOURCES)[number], Key> = {
  manual: "priceSrcManual",
  receipt: "priceSrcReceipt",
  flyer: "priceSrcFlyer",
  "retailer page": "priceSrcRetailer",
};
const text = (e: Event) => (e.target as HTMLInputElement).value;

function Field(p: {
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

function Buttons(p: {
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

function RemoveAsk(p: { text: string; busy: boolean; onYes: () => void; onNo: () => void }) {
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

/** What is wrong with a store form, as texts (empty: it can be saved). */
export function storeErrors(v: StoreValues, target: StoreInfo | null, stores: StoreInfo[]) {
  const taken = stores.some((s) => s.id !== target?.id && s.id === storeId(v.name));
  return {
    name: !v.name.trim()
      ? tr("storeNameMissing")
      : taken
        ? tr("storeNameTaken")
        : reservedStoreName(v.name)
          ? tr("storeNameReserved")
          : undefined,
    km: v.km.trim() !== "" && parseKm(v.km) === undefined ? tr("storeDistanceBad") : undefined,
  };
}

export function StoreForm(p: {
  values: StoreValues;
  onChange: (v: StoreValues) => void;
  /** The store the form was opened on; none: a new one. */
  target: StoreInfo | null;
  stores: StoreInfo[];
  /** Number of its price rows, for the question before it is removed. */
  prices: number;
  busy: boolean;
  onSave: () => void;
  onCancel: () => void;
  onRemove?: () => void;
}) {
  const [asked, setAsked] = useState(false);
  const [shown, setShown] = useState(false);
  const v = p.values;
  const set = (k: keyof StoreValues) => (x: string) => p.onChange({ ...v, [k]: x });
  const errors = storeErrors(v, p.target, p.stores);
  const submit = (e: Event) => {
    e.preventDefault();
    setShown(true);
    if (!errors.name && !errors.km) p.onSave();
  };
  return (
    <form class="rz-la-form" onSubmit={submit} noValidate>
      <Field
        id="rz-la-name"
        label={tr("storeName")}
        value={v.name}
        onInput={set("name")}
        error={shown ? errors.name : undefined}
        autofocus
      />
      <Field
        id="rz-la-ort"
        label={tr("storePlace")}
        value={v.place}
        onInput={set("place")}
        hint={tr("storePlaceHint")}
      />
      <Field
        id="rz-la-km"
        label={tr("storeDistance")}
        value={v.km}
        onInput={set("km")}
        mode="decimal"
        error={shown ? errors.km : undefined}
      />
      {asked ? (
        <RemoveAsk
          text={tr("storeRemoveAsk", { name: p.target?.name ?? "", n: p.prices })}
          busy={p.busy}
          onYes={() => p.onRemove?.()}
          onNo={() => setAsked(false)}
        />
      ) : (
        <Buttons
          saveLabel={tr("storeSave")}
          busy={p.busy}
          onCancel={p.onCancel}
          remove={p.onRemove ? { label: tr("storeRemove"), onClick: () => setAsked(true) } : undefined}
        />
      )}
    </form>
  );
}

const PROBLEM: Record<PriceProblem, Key> = {
  store: "priceProblemStore",
  item: "priceProblemItem",
  price: "priceProblemPrice",
  from: "priceProblemDate",
  until: "priceProblemDate",
  seen: "priceProblemDate",
};

/** The source select: the four sources, "not stated", and a source the note has in other words as it is. */
function SourceSelect(p: { value: string; onChange: (v: string) => void }) {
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

export function PriceForm(p: {
  fields: PriceFields;
  onChange: (f: PriceFields) => void;
  stores: StoreInfo[];
  busy: boolean;
  onSave: () => void;
  onCancel: () => void;
  onRemove?: () => void;
}) {
  const [shown, setShown] = useState(false);
  const f = p.fields;
  const set =
    <K extends keyof PriceFields>(k: K) =>
    (v: PriceFields[K]) =>
      p.onChange({ ...f, [k]: v });
  const bad = priceProblems(f);
  const err = (k: PriceProblem) => (shown && bad.includes(k) ? tr(PROBLEM[k]) : undefined);
  const submit = (e: Event) => {
    e.preventDefault();
    setShown(true);
    if (!bad.length) p.onSave();
  };
  const amountHint = amountUnreadable(f.amount) ? tr("priceAmountUnreadable") : tr("priceAmountHint");
  return (
    <form class="rz-la-form" onSubmit={submit} noValidate>
      <Field
        id="rz-pr-store"
        label={tr("priceStore")}
        value={f.store}
        onInput={set("store")}
        list="rz-pr-laeden"
        error={err("store")}
        autofocus={!f.store}
      />
      <datalist id="rz-pr-laeden">
        {p.stores.map((s) => (
          <option key={s.id} value={s.name} />
        ))}
      </datalist>
      <Field
        id="rz-pr-item"
        label={tr("priceItem")}
        value={f.item}
        onInput={set("item")}
        hint={tr("priceItemHint")}
        error={err("item")}
        autofocus={!!f.store && !f.item}
      />
      <Field id="rz-pr-brand" label={tr("priceBrand")} value={f.brand} onInput={set("brand")} />
      <div class="rz-la-paar">
        <Field
          id="rz-pr-price"
          label={tr("pricePrice")}
          value={f.price}
          onInput={set("price")}
          mode="decimal"
          error={err("price")}
        />
        <Field id="rz-pr-amount" label={tr("priceAmount")} value={f.amount} onInput={set("amount")} hint={amountHint} />
      </div>
      <div class="rz-la-paar">
        <Field
          id="rz-pr-from"
          label={tr("priceFrom")}
          value={f.from}
          onInput={set("from")}
          hint={tr("priceDateHint")}
          error={err("from")}
        />
        <Field
          id="rz-pr-until"
          label={tr("priceUntil")}
          value={f.until}
          onInput={set("until")}
          hint={tr("priceDateHint")}
          error={err("until")}
        />
      </div>
      <Field
        id="rz-pr-seen"
        label={tr("priceSeen")}
        value={f.seen}
        onInput={set("seen")}
        hint={tr("priceDateHint")}
        error={err("seen")}
      />
      <SourceSelect value={f.source} onChange={set("source")} />
      <label class="rz-haken-zeile rz-set-schalter">
        <input
          type="checkbox"
          checked={f.appOnly}
          onChange={(e) => set("appOnly")((e.target as HTMLInputElement).checked)}
        />
        <span>{tr("priceAppOnly")}</span>
      </label>
      <Buttons
        saveLabel={tr("priceSave")}
        busy={p.busy}
        onCancel={p.onCancel}
        remove={p.onRemove ? { label: tr("priceRemove"), onClick: p.onRemove } : undefined}
      />
    </form>
  );
}
