// The section "Items" of the page "Purchase history" (ADR 0014 "History view", part 10): a search field (local, no request) and the items bought in the
// chosen year, most purchases first; a tap opens the item. View only, no Obsidian.
import { useMemo } from "preact/hooks";
import { tr } from "../i18n";
import { itemsOfYear, searchItems, type HistoryItem } from "../receiptItems";
import { Icon } from "./icons";
import { unitText } from "./receiptItemUi";

/** Without a search the list shows this many; the search finds the rest. */
const SHOWN = 40;

const countText = (n: number) => (n === 1 ? tr("receiptHistoryCountOne") : tr("receiptHistoryCount", { count: n }));

export function ItemList(p: {
  items: readonly HistoryItem[];
  year: number;
  lang: string;
  /** The search lives in the page, so it stays while an item is open. */
  query: string;
  onQuery: (q: string) => void;
  onOpen: (key: string) => void;
}) {
  const { query, onQuery: setQuery } = p;
  const ofYear = useMemo(() => itemsOfYear(p.items, p.year), [p.items, p.year]);
  const found = useMemo(() => searchItems(ofYear, query), [ofYear, query]);
  const rows = query.trim() ? found : found.slice(0, SHOWN);
  return (
    <section class="rz-vl-gruppe" aria-label={tr("receiptItemsTitle")}>
      <h2 class="rz-h2">{tr("receiptItemsTitle")}</h2>
      {ofYear.length === 0 ? (
        <p class="rz-leise">{tr("receiptItemsNoneYear")}</p>
      ) : (
        <>
          <label class="rz-suche">
            <Icon n="suche" />
            <span class="rz-sr">{tr("receiptItemsSearch")}</span>
            <input
              type="search"
              data-item-search
              enterkeyhint="search"
              autocomplete="off"
              spellcheck={false}
              placeholder={tr("receiptItemsSearch")}
              value={query}
              onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            />
            {query && (
              <button type="button" class="rz-suche-weg" aria-label={tr("clearSearch")} onClick={() => setQuery("")}>
                <Icon n="x" large={14} />
              </button>
            )}
          </label>
          {rows.length === 0 && (
            <p class="rz-leise" role="status">
              {tr("receiptItemsNone")}
            </p>
          )}
          <ul class="rz-vl-liste rz-art-liste">
            {rows.map((i) => {
              const last = i.summary.last;
              const price = last ? unitText(last, p.lang) : "";
              return (
                <li key={i.key}>
                  <button
                    type="button"
                    class="rz-art-zeile"
                    data-item={i.key}
                    aria-label={
                      last
                        ? tr("receiptItemsRow", { name: i.name, count: countText(i.purchases.length), price })
                        : tr("receiptItemsRowNoPrice", { name: i.name, count: countText(i.purchases.length) })
                    }
                    onClick={() => p.onOpen(i.key)}
                  >
                    <span class="rz-vl-name">{i.name}</span>
                    <span class="rz-leise">{countText(i.purchases.length)}</span>
                    {last && <span class="rz-art-preis">{tr("receiptItemsLast", { price })}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          {!query.trim() && found.length > SHOWN && (
            <p class="rz-vl-fuss">{tr("receiptItemsMore", { count: SHOWN })}</p>
          )}
        </>
      )}
    </section>
  );
}
