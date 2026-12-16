// The variants of the plan on the page "Shopping plan" (ADR 0016): one button per number of stores, side by side ("1 Laden: 34,20 €", "2 Läden: 32,10 €,
// spart 2,10 €, 3,1 km mehr"). A tap shows that variant's plan below. Display only; the choice goes to the page's state (src/ui/shopPlanUi.ts).
// Part of the UI from src/ui/shopPlanPage.tsx (Preact).
import { tr } from "../i18n";
import { EPS } from "../money";
import { sumText } from "../shopPlanAdvice";
import { formatKm } from "./formatKm";
import type { VariantView } from "../shopVariants";
import { money, standInText } from "./shopPlanParts";

/** "1 Laden: 34,20 €": the number of stores and the total; "ca. 32,14 €" when an estimate is part of it (the estimated part itself is in the breakdown of the page). */
export const variantHead = (v: VariantView): string => {
  const sum = sumText(v.total, (v.estimated ?? 0) > EPS);
  return v.stores === 1 ? tr("shopVariantOne", { sum }) : tr("shopVariantMany", { n: v.stores, sum });
};

/** "spart 2,10 €, 3,1 km mehr": against the variant before it; the km only when they are known. */
export const variantDetail = (v: VariantView): string =>
  [
    v.saving !== undefined ? tr("shopVariantSaves", { sum: money(v.saving) }) : "",
    standInText({ elsewhere: v.elsewhere }),
    v.covers ? (v.covers === 1 ? tr("shopVariantCoversOne") : tr("shopVariantCovers", { n: v.covers })) : "",
    v.extraKm === undefined
      ? ""
      : tr(v.extraKm > 0 ? "shopVariantKmMore" : "shopVariantKmLess", { km: formatKm(Math.abs(v.extraKm), true) }),
  ]
    .filter(Boolean)
    .join(", ");

export function PlanVariants({ variants, onPick }: { variants: VariantView[]; onPick: (stores: number) => void }) {
  if (variants.length < 2) return null;
  return (
    <div class="rz-sp-varianten" role="group" aria-label={tr("shopVariants")}>
      {variants.map((v) => {
        const detail = variantDetail(v);
        return (
          <button
            key={v.stores}
            type="button"
            class={v.selected ? "rz-sp-variante an" : "rz-sp-variante"}
            aria-pressed={v.selected}
            data-variant={v.stores}
            onClick={() => onPick(v.stores)}
          >
            <span class="rz-sp-variante-kopf">{variantHead(v)}</span>
            {detail && <span class="rz-sp-variante-rest">{detail}</span>}
          </button>
        );
      })}
    </div>
  );
}
