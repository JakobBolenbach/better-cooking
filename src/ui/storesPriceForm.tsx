// The form of one price book row on the page "Stores & prices" (issue #238): a field per column, the source and "app only". Each field says
// what is wrong with it before the row is saved (src/storesEdit.ts checks again). Part of the UI from src/ui/storesPage.tsx (Preact).
import { useState } from "preact/hooks";
import type { PriceFields } from "../storesCells";
import { amountUnreadable, priceProblems, type PriceProblem } from "../storesEdit";
import type { StoreInfo } from "../storesNote";
import type { Key } from "../i18n";
import { tr } from "../i18n";
import { Buttons, Field, SourceSelect } from "./storesFields";

const PROBLEM: Record<PriceProblem, Key> = {
  store: "priceProblemStore",
  item: "priceProblemItem",
  price: "priceProblemPrice",
  from: "priceProblemDate",
  until: "priceProblemDate",
  seen: "priceProblemDate",
};

type Set = <K extends keyof PriceFields>(k: K) => (v: PriceFields[K]) => void;

/** Store, item, brand, price and amount. */
function PriceBasics(p: {
  f: PriceFields;
  set: Set;
  err: (k: PriceProblem) => string | undefined;
  stores: StoreInfo[];
}) {
  const { f, set, err } = p;
  const amountHint = amountUnreadable(f.amount) ? tr("priceAmountUnreadable") : tr("priceAmountHint");
  return (
    <>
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
    </>
  );
}

/** The offer dates, the day seen, the source and "app only". */
function PriceWhen(p: {
  f: PriceFields;
  set: Set;
  err: (k: PriceProblem) => string | undefined;
  onChange: (f: PriceFields) => void;
}) {
  const { f, set, err } = p;
  return (
    <>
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
      <SourceSelect
        value={f.source}
        note={f.note}
        onChange={(v) => p.onChange({ ...f, source: v, ...(v === "receipt" ? {} : { note: undefined }) })}
      />
      <label class="rz-haken-zeile rz-set-schalter">
        <input
          type="checkbox"
          checked={f.appOnly}
          onChange={(e) => set("appOnly")((e.target as HTMLInputElement).checked)}
        />
        <span>{tr("priceAppOnly")}</span>
      </label>
    </>
  );
}

/** The fields of a price row, one per column. */
function PriceFieldRows(p: {
  f: PriceFields;
  set: Set;
  onChange: (f: PriceFields) => void;
  err: (k: PriceProblem) => string | undefined;
  stores: StoreInfo[];
}) {
  return (
    <>
      <PriceBasics {...p} />
      <PriceWhen f={p.f} set={p.set} err={p.err} onChange={p.onChange} />
    </>
  );
}

export function PriceForm(p: {
  fields: PriceFields;
  onChange: (f: PriceFields) => void;
  stores: StoreInfo[];
  busy: boolean;
  /** The row is gone from the note (or changed): saving adds it as a new row. */
  lost?: boolean;
  onSave: () => void;
  onCancel: () => void;
  onRemove?: () => void;
}) {
  const [shown, setShown] = useState(false);
  const f = p.fields;
  const set: Set = (k) => (v) => p.onChange({ ...f, [k]: v });
  const bad = priceProblems(f);
  const err = (k: PriceProblem) => (shown && bad.includes(k) ? tr(PROBLEM[k]) : undefined);
  const submit = (e: Event) => {
    e.preventDefault();
    setShown(true);
    if (!bad.length) p.onSave();
  };
  return (
    <form class="rz-la-form" onSubmit={submit} noValidate>
      <PriceFieldRows f={f} set={set} onChange={p.onChange} err={err} stores={p.stores} />
      <Buttons
        saveLabel={tr(p.lost ? "priceSaveNew" : "priceSave")}
        busy={p.busy}
        onCancel={p.onCancel}
        remove={p.onRemove ? { label: tr("priceRemove"), onClick: p.onRemove } : undefined}
      />
    </form>
  );
}
