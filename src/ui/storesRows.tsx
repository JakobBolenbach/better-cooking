// Rows of the page "Stores & prices" (issue #238): the store list and the price book groups, each row a button that opens its form in
// place. Part of the UI from src/ui/storesPage.tsx (Preact).
import type { ComponentChildren } from "preact";
import { parseDateInput } from "../dates";
import type { PriceEntry, StoreInfo } from "../storesNote";
import { entryId, formatEuro, validToday, type ItemGroup } from "../storesView";
import { decimalSeparator, formatDate, language, locale, tr } from "../i18n";
import { Icon } from "./icons";

const day = (s: string): string => formatDate(parseDateInput(s) ?? s);

function storeFacts(s: StoreInfo): string {
  const km = s.km === undefined ? "" : tr("storeKm", { km: String(s.km).replace(".", decimalSeparator()) });
  return [s.place, km, s.inNote ? "" : tr("storeOnlyInPrices")].filter(Boolean).join(" · ");
}

/** The row of a price in two parts: store and price, then what else is known. */
function priceFacts(e: PriceEntry, today: string): { main: string; rest: string } {
  const f = e.fields;
  const price = e.row ? formatEuro(e.row.price, locale(language())) : f.price;
  const offer = f.until
    ? tr("priceOfferUntil", { date: day(f.until) })
    : f.from
      ? tr("priceOfferFrom", { date: day(f.from) })
      : "";
  const rest = [
    f.brand,
    offer,
    e.row && !validToday(e, today) ? tr("priceInactive") : "",
    f.appOnly ? tr("priceApp") : "",
    f.seen ? tr("priceSeenOn", { date: day(f.seen) }) : "",
    e.row ? "" : tr("priceUnused"),
  ];
  return { main: `${f.store}: ${price}${f.amount ? ` / ${f.amount}` : ""}`, rest: rest.filter(Boolean).join(" · ") };
}

function Row(p: { form: string; label: string; main: string; rest: string; onOpen: () => void }) {
  return (
    <button type="button" class="rz-nav-zeile" data-form={p.form} aria-label={p.label} onClick={p.onOpen}>
      <span class="rz-setup-zeile-text">
        <span class="rz-nav-name">{p.main}</span>
        {p.rest && <span class="rz-leise rz-setup-zeile-wert">{p.rest}</span>}
      </span>
      <Icon n="rechts" />
    </button>
  );
}

export function StoreRows(p: {
  stores: StoreInfo[];
  /** The id of the store whose form is open. */
  editing?: string;
  form: () => ComponentChildren;
  onOpen: (s: StoreInfo) => void;
}) {
  return (
    <ul class="rz-nav">
      {p.stores.map((s) => (
        <li key={s.id}>
          {p.editing === s.id ? (
            p.form()
          ) : (
            <Row
              form={`store:${s.id}`}
              label={tr("storeEditLabel", { name: s.name })}
              main={s.name}
              rest={storeFacts(s)}
              onOpen={() => p.onOpen(s)}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

export function PriceGroups(p: {
  groups: ItemGroup[];
  today: string;
  /** The id of the row whose form is open. */
  editing?: string;
  form: () => ComponentChildren;
  onOpen: (e: PriceEntry) => void;
}) {
  return (
    <>
      {p.groups.map((g) => (
        <div key={g.key} class="rz-la-gruppe">
          <h3 class="rz-la-artikel">{g.name}</h3>
          <ul class="rz-nav">
            {g.entries.map((e) => (
              <li key={entryId(e)}>
                {p.editing === entryId(e) ? (
                  p.form()
                ) : (
                  <Row
                    form={`price:${entryId(e)}`}
                    label={tr("priceEditLabel", { name: e.fields.item, store: e.fields.store })}
                    {...priceFacts(e, p.today)}
                    onOpen={() => p.onOpen(e)}
                  />
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}
