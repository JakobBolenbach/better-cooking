// The form of one store on the page "Stores & prices" (issue #238): name, place, distance. It checks what it can before it saves and says what
// is wrong at the field; the note is only written with readable values (src/storesEdit.ts checks again). Plain fields, Enter saves, Esc is
// a layer of the App. The form for a price row is src/ui/storesPriceForm.tsx.
import { useState } from "preact/hooks";
import { parseKm } from "../storesCells";
import { reservedStoreName } from "../storesEdit";
import { storeId, type StoreInfo } from "../storesNote";
import { tr } from "../i18n";
import { Buttons, Field, RemoveAsk } from "./storesFields";
import type { StoreValues } from "./storesUi";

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

/** The fields of a store. */
function StoreFieldRows(p: {
  v: StoreValues;
  set: (k: keyof StoreValues) => (x: string) => void;
  errors: ReturnType<typeof storeErrors>;
  shown: boolean;
}) {
  const { v, set, errors, shown } = p;
  return (
    <>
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
    </>
  );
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
  /** The store is gone from the note: saving adds it again. */
  lost?: boolean;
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
      <StoreFieldRows v={v} set={set} errors={errors} shown={shown} />
      {asked ? (
        <RemoveAsk
          text={tr("storeRemoveAsk", { name: p.target?.name ?? "", n: p.prices })}
          busy={p.busy}
          onYes={() => p.onRemove?.()}
          onNo={() => setAsked(false)}
        />
      ) : (
        <Buttons
          saveLabel={tr(p.lost ? "storeSaveNew" : "storeSave")}
          busy={p.busy}
          onCancel={p.onCancel}
          remove={p.onRemove ? { label: tr("storeRemove"), onClick: () => setAsked(true) } : undefined}
        />
      )}
    </form>
  );
}
