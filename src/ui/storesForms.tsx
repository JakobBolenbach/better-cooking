// The two forms of the page "Stores & prices" (issue #238): one store (name, place, distance) and one price book row (a field per column,
// source, app only). Each checks what it can before it saves and says what is wrong at the field; the note is only written with
// readable values (src/storesEdit.ts checks again). Plain fields, one column on a phone, Enter saves, Esc is a layer of the App.
import { useState } from "preact/hooks";
import { SOURCES, parseKm } from "../storesCells";
import type { PriceFields } from "../storesCells";
import { amountUnreadable, priceProblems, type PriceProblem } from "../storesEdit";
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

function Buttons(p: { saveLabel: string; onCancel: () => void; remove?: { label: string; onClick: () => void } }) {
  return (
    <div class="rz-la-knoepfe">
      <button type="submit" class="rz-knopf rz-knopf-haupt">
        {p.saveLabel}
      </button>
      <button type="button" class="rz-knopf" onClick={p.onCancel}>
        {tr("storeCancel")}
      </button>
      {p.remove && (
        <button type="button" class="rz-knopf rz-knopf-gefahr" onClick={p.remove.onClick}>
          {p.remove.label}
        </button>
      )}
    </div>
  );
}

export interface StoreValues {
  name: string;
  place: string;
  km?: number;
}

export function StoreForm(p: {
  /** The store being changed; none: a new one. */
  store?: StoreInfo;
  stores: StoreInfo[];
  /** Number of its price rows, for the question before it is removed. */
  prices: number;
  onSave: (v: StoreValues) => void;
  onCancel: () => void;
  onRemove?: () => void;
}) {
  const [name, setName] = useState(p.store?.name ?? "");
  const [place, setPlace] = useState(p.store?.place ?? "");
  const [km, setKm] = useState(p.store?.km === undefined ? "" : String(p.store.km));
  const [asked, setAsked] = useState(false);
  const [shown, setShown] = useState(false);
  const taken = p.stores.some((s) => s !== p.store && s.id === storeId(name));
  const kmBad = km.trim() !== "" && parseKm(km) === undefined;
  const errors = {
    name: !name.trim() ? tr("storeNameMissing") : taken ? tr("storeNameTaken") : undefined,
    km: kmBad ? tr("storeDistanceBad") : undefined,
  };
  const submit = (e: Event) => {
    e.preventDefault();
    setShown(true);
    if (errors.name || errors.km) return;
    p.onSave({ name: name.trim(), place, km: km.trim() === "" ? undefined : parseKm(km) });
  };
  return (
    <form class="rz-la-form" onSubmit={submit} noValidate>
      <Field
        id="rz-la-name"
        label={tr("storeName")}
        value={name}
        onInput={setName}
        error={shown ? errors.name : undefined}
        autofocus
      />
      <Field id="rz-la-ort" label={tr("storePlace")} value={place} onInput={setPlace} hint={tr("storePlaceHint")} />
      <Field
        id="rz-la-km"
        label={tr("storeDistance")}
        value={km}
        onInput={setKm}
        mode="decimal"
        error={shown ? errors.km : undefined}
      />
      {asked ? (
        <div class="rz-la-frage" role="alert">
          <p>{tr("storeRemoveAsk", { name: p.store?.name ?? "", n: p.prices })}</p>
          <div class="rz-la-knoepfe">
            <button type="button" class="rz-knopf rz-knopf-gefahr" onClick={p.onRemove}>
              {tr("storeRemoveConfirm")}
            </button>
            <button type="button" class="rz-knopf" onClick={() => setAsked(false)}>
              {tr("storeCancel")}
            </button>
          </div>
        </div>
      ) : (
        <Buttons
          saveLabel={tr("storeSave")}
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

export function PriceForm(p: {
  initial: PriceFields;
  stores: StoreInfo[];
  onSave: (f: PriceFields) => void;
  onCancel: () => void;
  onRemove?: () => void;
}) {
  const [f, setF] = useState(p.initial);
  const [shown, setShown] = useState(false);
  const set =
    <K extends keyof PriceFields>(k: K) =>
    (v: PriceFields[K]) =>
      setF((x) => ({ ...x, [k]: v }));
  const bad = priceProblems(f);
  const err = (k: PriceProblem) => (shown && bad.includes(k) ? tr(PROBLEM[k]) : undefined);
  const sources = SOURCES.some((s) => s === f.source) || !f.source ? SOURCES : [...SOURCES, f.source];
  const submit = (e: Event) => {
    e.preventDefault();
    setShown(true);
    if (!bad.length) p.onSave(f);
  };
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
        <Field
          id="rz-pr-amount"
          label={tr("priceAmount")}
          value={f.amount}
          onInput={set("amount")}
          hint={amountUnreadable(f.amount) ? tr("priceAmountUnreadable") : tr("priceAmountHint")}
        />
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
      <div class="rz-feld rz-la-feld">
        <label for="rz-pr-source" class="rz-feld-name">
          {tr("priceSource")}
        </label>
        <select
          id="rz-pr-source"
          value={f.source}
          onChange={(e) => set("source")((e.target as HTMLSelectElement).value)}
        >
          <option value="">{tr("priceSourceNone")}</option>
          {sources.map((s) => (
            <option key={s} value={s}>
              {SOURCE_LABEL[s as keyof typeof SOURCE_LABEL] ? tr(SOURCE_LABEL[s as keyof typeof SOURCE_LABEL]) : s}
            </option>
          ))}
        </select>
      </div>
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
        onCancel={p.onCancel}
        remove={p.onRemove ? { label: tr("priceRemove"), onClick: p.onRemove } : undefined}
      />
    </form>
  );
}
