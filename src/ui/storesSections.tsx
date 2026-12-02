// The two sections of the page "Stores & prices" (issue #238): the stores and the price book, each with the button that opens a new form.
// A form is drawn where its row is; one whose store or row is gone from the note (or was marked lost) is drawn at the end of its section.
// Part of the UI from src/ui/storesPage.tsx (Preact).
import type { ComponentChildren } from "preact";
import type { PriceEntry, StoreInfo, StoresNote } from "../storesNote";
import { entryId, type ItemGroup } from "../storesView";
import { tr } from "../i18n";
import { Icon } from "./icons";
import { PriceGroups, StoreRows } from "./storesRows";
import type { StoresUi } from "./storesUi";

function AddButton(p: { kind: "store" | "price"; label: string; secondary?: boolean; onClick: () => void }) {
  return (
    <button type="button" class="rz-knopf rz-knopf-klein" data-add={p.kind} onClick={p.onClick}>
      {!p.secondary && <Icon n="plus" large={15} />} {p.label}
    </button>
  );
}

export function StoresSection(p: {
  note: StoresNote;
  ui: StoresUi;
  form: () => ComponentChildren;
  onOpen: (s: StoreInfo | null) => void;
}) {
  const { note, ui } = p;
  const d = ui.draft?.kind === "store" ? ui.draft : null;
  const target = d?.target;
  const gone = !!d && (!!d.lost || (!!target && !note.stores.some((s) => s.id === target.id)));
  return (
    <section aria-labelledby="rz-la-laeden">
      <h2 id="rz-la-laeden" class="rz-setup-unter">
        {tr("storesHeading")}
      </h2>
      {!note.stores.length && ui.form !== "store:new" && <p class="rz-ue-info">{tr("storesEmpty")}</p>}
      <StoreRows stores={note.stores} editing={target?.id} form={p.form} onOpen={p.onOpen} />
      {ui.form === "store:new" || gone ? (
        p.form()
      ) : (
        <div class="rz-fi-knoepfe">
          <AddButton kind="store" label={tr("nearOther")} secondary onClick={() => p.onOpen(null)} />
        </div>
      )}
    </section>
  );
}

export function PricesSection(p: {
  note: StoresNote;
  groups: ItemGroup[];
  today: string;
  ui: StoresUi;
  form: () => ComponentChildren;
  onOpen: (e: PriceEntry | null) => void;
}) {
  const { note, ui } = p;
  const d = ui.draft?.kind === "price" ? ui.draft : null;
  const target = d?.target;
  const gone = !!d && (!!d.lost || (!!target && !note.prices.some((e) => entryId(e) === entryId(target))));
  return (
    <section aria-labelledby="rz-la-preise">
      <h2 id="rz-la-preise" class="rz-setup-unter">
        {tr("pricesHeading")}
      </h2>
      {!p.groups.length && ui.form !== "price:new" && <p class="rz-ue-info">{tr("pricesEmpty")}</p>}
      <PriceGroups
        groups={p.groups}
        today={p.today}
        editing={target ? entryId(target) : undefined}
        form={p.form}
        onOpen={p.onOpen}
      />
      {ui.form === "price:new" || gone ? (
        p.form()
      ) : (
        <AddButton kind="price" label={tr("priceAdd")} onClick={() => p.onOpen(null)} />
      )}
    </section>
  );
}
