// Rows of the page "Stores & prices" (issue #238): the store list and the price book groups, each row a button that opens its form in
// place. Part of the UI from src/ui/storesPage.tsx (Preact).
import { formatMoney } from "../storesCells";
import type { PriceFields } from "../storesCells";
import type { PriceEntry, StoreInfo } from "../storesNote";
import { entryId, type ItemGroup } from "../storesView";
import { language, tr } from "../i18n";
import { Icon } from "./icons";
import { PriceForm, StoreForm, type StoreValues } from "./storesForms";
import type { StoresUi } from "./storesUi";

function storeFacts(s: StoreInfo): string {
  const km =
    s.km === undefined ? "" : tr("storeKm", { km: String(s.km).replace(".", language() === "de" ? "," : ".") });
  return [s.place, km, s.inNote ? "" : tr("storeOnlyInPrices")].filter(Boolean).join(" · ");
}

/** The row of a price in two parts: store and price, then what else is known. */
function priceFacts(e: PriceEntry): { main: string; rest: string } {
  const f = e.fields;
  const price = e.row ? formatMoney(e.row.price, language()) : f.price;
  const per = f.amount ? ` / ${f.amount}` : "";
  const offer = f.until
    ? tr("priceOfferUntil", { date: f.until })
    : f.from
      ? tr("priceOfferFrom", { date: f.from })
      : "";
  const rest = [
    f.brand,
    offer,
    f.appOnly ? tr("priceApp") : "",
    f.seen ? tr("priceSeenOn", { date: f.seen }) : "",
    e.row ? "" : tr("priceUnused"),
  ];
  return { main: `${f.store}: ${price}${per}`, rest: rest.filter(Boolean).join(" · ") };
}

export function StoreRows(p: {
  stores: StoreInfo[];
  ui: StoresUi;
  onSave: (s: StoreInfo | undefined, v: StoreValues) => void;
  onRemove: (s: StoreInfo) => void;
  count: (s: StoreInfo) => number;
}) {
  return (
    <ul class="rz-nav">
      {p.stores.map((s) =>
        p.ui.form === `store:${s.id}` ? (
          <li key={s.id}>
            <StoreForm
              store={s}
              stores={p.stores}
              prices={p.count(s)}
              onSave={(v) => p.onSave(s, v)}
              onCancel={() => p.ui.setForm(null)}
              onRemove={() => p.onRemove(s)}
            />
          </li>
        ) : (
          <li key={s.id}>
            <button
              type="button"
              class="rz-nav-zeile"
              data-form={`store:${s.id}`}
              aria-label={tr("storeEditLabel", { name: s.name })}
              onClick={() => p.ui.setForm(`store:${s.id}`)}
            >
              <span class="rz-setup-zeile-text">
                <span class="rz-nav-name">{s.name}</span>
                {storeFacts(s) && <span class="rz-leise rz-setup-zeile-wert">{storeFacts(s)}</span>}
              </span>
              <Icon n="rechts" />
            </button>
          </li>
        ),
      )}
    </ul>
  );
}

export function PriceGroups(p: {
  groups: ItemGroup[];
  stores: StoreInfo[];
  ui: StoresUi;
  onSave: (e: PriceEntry, f: PriceFields) => void;
  onRemove: (e: PriceEntry) => void;
}) {
  return (
    <>
      {p.groups.map((g) => (
        <div key={g.key} class="rz-la-gruppe">
          <h3 class="rz-la-artikel">{g.name}</h3>
          <ul class="rz-nav">
            {g.entries.map((e) => (
              <li key={entryId(e)}>
                {p.ui.form === `price:${entryId(e)}` ? (
                  <PriceForm
                    initial={e.fields}
                    stores={p.stores}
                    onSave={(f) => p.onSave(e, f)}
                    onCancel={() => p.ui.setForm(null)}
                    onRemove={() => p.onRemove(e)}
                  />
                ) : (
                  <button
                    type="button"
                    class="rz-nav-zeile"
                    data-form={`price:${entryId(e)}`}
                    aria-label={tr("priceEditLabel", { name: e.fields.item, store: e.fields.store })}
                    onClick={() => p.ui.setForm(`price:${entryId(e)}`)}
                  >
                    <span class="rz-setup-zeile-text">
                      <span class="rz-nav-name">{priceFacts(e).main}</span>
                      {priceFacts(e).rest && <span class="rz-leise rz-setup-zeile-wert">{priceFacts(e).rest}</span>}
                    </span>
                    <Icon n="rechts" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}
