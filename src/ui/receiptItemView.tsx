// The view of one item inside the page "Purchase history" (ADR 0014 "History view", part 10): the summary, the unit price over time and the purchases of
// all years, newest first; a tap on a purchase opens its receipt note. View only, no Obsidian.
import type { ComponentChildren } from "preact";
import { formatDate, tr } from "../i18n";
import { crowdedKeys } from "../receiptHistory";
import type { HistoryItem, ItemPurchase, PricePoint } from "../receiptItems";
import { PageTitle } from "./pageTitle";
import { euro } from "./receiptHistoryParts";
import { OfferMark, Trend, unitText } from "./receiptItemUi";

const num = (n: number, lang: string) => new Intl.NumberFormat(lang, { maximumFractionDigits: 3 }).format(n);

function Fact(p: { label: string; point?: PricePoint; lang: string }) {
  if (!p.point) return null;
  return (
    <p class="rz-art-fakt">
      <span class="rz-feld-name">{p.label}</span>
      <strong class="rz-vl-wert">{unitText(p.point, p.lang)}</strong>
      <span class="rz-leise">
        {tr("receiptItemFact", { date: formatDate(p.point.date), chain: p.point.chain })}
        <OfferMark kind={p.point.kind} />
      </span>
    </p>
  );
}

/** What the line says about the amount: the quantity, the pack and the unit price, small under the row. */
function detail(p: ItemPurchase, lang: string): string {
  const qty = p.qty !== undefined && (p.qty !== 1 || p.unit) ? `${num(p.qty, lang)}${p.unit ? ` ${p.unit}` : ""}` : "";
  return [qty, p.pack, p.unitPrice ? unitText(p.unitPrice, lang) : tr("receiptItemNoPrice")]
    .filter(Boolean)
    .join(" · ");
}

export function ItemView(p: {
  item: HistoryItem;
  lang: string;
  onBack: () => void;
  backLabel: string;
  onOpen: (path: string) => void;
  /** A refused drop: under the title, as on the history. */
  notice?: ComponentChildren;
}) {
  const { item, lang } = p;
  // Two purchases of one store on one day are told apart by the time (the rule of the list "Purchases").
  const crowded = crowdedKeys(item.purchases);
  const s = item.summary;
  const mixed = item.purchases.some((x) => x.unitPrice && x.unitPrice.per !== s.per);
  return (
    <>
      <PageTitle title={item.name} onBack={p.onBack} backAlways backLabel={p.backLabel} />
      {p.notice}
      <p class="rz-ue-info">{tr("receiptItemAllYears")}</p>
      <div class="rz-art-fakten" role="status">
        <Fact label={tr("receiptItemLast")} point={s.last} lang={lang} />
        <Fact label={tr("receiptItemLowest")} point={s.lowest} lang={lang} />
        <Fact label={tr("receiptItemHighest")} point={s.highest} lang={lang} />
        {mixed && <p class="rz-vl-fuss">{tr("receiptItemOtherUnits")}</p>}
      </div>
      {s.per && <Trend purchases={item.purchases} per={s.per} lang={lang} />}
      <section class="rz-vl-gruppe" aria-label={tr("receiptHistoryList")}>
        <h2 class="rz-h2">
          {tr("receiptHistoryList")} <span class="rz-leise">{item.purchases.length}</span>
        </h2>
        <ul class="rz-vl-liste">
          {item.purchases.map((x, i) => {
            const time = x.time && crowded.has(`${x.date}\n${x.chain}`) ? x.time : "";
            return (
              <li key={`${x.path}#${i}`}>
                <button type="button" class="rz-art-kauf" onClick={() => p.onOpen(x.path)}>
                  <span class="rz-vl-datum">{formatDate(x.date)}</span>
                  <span class="rz-vl-name">
                    {x.chain}
                    {time && <span class="rz-leise"> {time}</span>} <OfferMark kind={x.kind} />
                  </span>
                  <span class="rz-vl-wert">{euro(x.totalCents, lang)}</span>
                  <span class="rz-leise rz-art-detail">{detail(x, lang)}</span>
                  <span class="rz-sr">, {tr("receiptItemOpenNote")}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
