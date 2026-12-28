// "Other options" on the short page "Shopping plan" (#647): the kind of plan (best plan or only these stores) with the store ticks, and the variants of 1, 2, 3 stores.
// One level deeper than the recommendation (a disclosure); a choice updates the shared plan state (src/ui/shopPlanUi.ts), so the page and the shopping list follow.
// Part of the UI from src/ui/shopPlanPage.tsx (Preact).
import { tr } from "../i18n";
import type { StoreCover } from "../shopStoreCover";
import type { VariantView } from "../shopVariants";
import { Disclosure } from "./disclosure";
import { PlanVariants } from "./shopPlanVariants";
import { MaxStepper } from "./shopPlanMax";
import type { PlanMode } from "./shopPlanUi";

function Controls(p: {
  mode: PlanMode;
  onMode: (m: PlanMode) => void;
  max: number;
  /** The number of stores the user uses: the stepper goes no higher. */
  top?: number;
  /** How many of them have prices for the list, said under the stepper (unset until the plan is worked out). */
  cover?: StoreCover;
  /** Sets the maximum of stores (the setting); unset: the plan page shows no stepper. */
  onMax?: (next: (current: number) => number) => void;
  stores: { id: string; name: string }[];
  chosen: string[];
  onToggle: (id: string) => void;
}) {
  const modes: [PlanMode, string][] = [
    // With the stepper beside it the number is said once, there.
    [
      "atMost",
      p.onMax
        ? tr("shopPlanModeBestPlain")
        : p.max === 1
          ? tr("shopPlanModeBestOne")
          : tr("shopPlanModeBest", { n: p.max }),
    ],
    ["chosen", tr("shopPlanModeChosen")],
  ];
  return (
    <div class="rz-sp-steuer">
      <div class="rz-segment rz-sp-modi" role="radiogroup" aria-label={tr("shopPlanModes")}>
        {modes.map(([m, label]) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={p.mode === m}
            class={p.mode === m ? "an" : ""}
            onClick={() => p.onMode(m)}
          >
            {label}
          </button>
        ))}
      </div>
      {p.mode === "atMost" && p.onMax && <MaxStepper max={p.max} top={p.top} cover={p.cover} onSet={p.onMax} />}
      {p.mode === "chosen" && (
        <fieldset class="rz-sp-laeden">
          <legend class="rz-leise">{tr("shopPlanPick")}</legend>
          {p.stores.map((s) => (
            <label key={s.id} class="rz-haken-zeile rz-sp-wahl">
              <input type="checkbox" checked={p.chosen.includes(s.id)} onChange={() => p.onToggle(s.id)} />
              {s.name}
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}

export function PlanOptions(p: {
  mode: PlanMode;
  onMode: (m: PlanMode) => void;
  max: number;
  top?: number;
  cover?: StoreCover;
  onMax?: (next: (current: number) => number) => void;
  stores: { id: string; name: string }[];
  chosen: string[];
  onToggle: (id: string) => void;
  variants: VariantView[];
  onPick: (stores: number) => void;
  /** Starts open: where there is no plan yet, the ticks are what the user needs. */
  startOpen?: boolean;
}) {
  const { variants, onPick, startOpen, ...controls } = p;
  // "Other options" are the variants; with none to choose the disclosure is for the stores.
  const label = tr(variants.length > 1 ? "shopOptions" : "shopOptionsStores");
  return (
    <Disclosure class="rz-sp-optionen" closedLabel={label} openLabel={label} startOpen={startOpen}>
      <Controls {...controls} />
      <PlanVariants variants={variants} onPick={onPick} />
    </Disclosure>
  );
}
