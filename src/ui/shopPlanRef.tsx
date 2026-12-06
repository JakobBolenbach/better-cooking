// The reference prices of the page "Shopping plan" (#337, ADR 0012 D9): "≈ x,xx € Richtpreis (Aldi Nord)" for the items no chain of the plan prices, each with its estimate; the sum is part of the total ("of which estimated").
// An estimate, part of the shown total ("davon geschätzt"), never of the plan's own `total`; no "Not this product" buttons (it is no buy line). Display only.
import { tr } from "../i18n";
import type { ReferenceView } from "../shopPlanReference";
import type { LineView } from "../shopPlanView";
import { lineFacts, money } from "./shopPlanParts";

export function ReferenceSection({ reference }: { reference: ReferenceView<LineView> }) {
  return (
    <section class="rz-sp-laden rz-sp-richt" data-reference>
      <h2 class="rz-sp-kopf">{tr("shopRefTitle")}</h2>
      <p class="rz-leise">{tr("shopRefIntro")}</p>
      <ul class="rz-sp-liste">
        {reference.items.map((r, i) => (
          <li key={i} class="rz-sp-zeile">
            <span class="rz-sp-text">
              <span class="rz-sp-name">{r.line.title}</span>
              {r.line.product && <span class="rz-sp-produkt">{r.line.product}</span>}
              <span class="rz-leise rz-sp-fakten">
                {[tr("shopRefSource", { chain: r.chain }), lineFacts(r.line)].filter(Boolean).join(" · ")}
              </span>
            </span>
            <span class="rz-sp-preis">{tr("shopRefPrice", { sum: money(r.line.price) })}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
