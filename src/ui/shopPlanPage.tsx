// The page "Shopping plan" (#238, ADR 0012): a cheap plan for the open items of the shopping list from the Stores note's prices, per store
// with a subtotal, the total and notes. Display only: it writes nothing. Part of the UI from src/ui/App.tsx (Preact).
import { useMemo, useState } from "preact/hooks";
import { todayIso } from "../parse";
import type { Settings } from "../settings";
import { planInput, runPlan, shopSettingsOf } from "../shopPlanItems";
import { planEmpty, planView, type PlanEmpty } from "../shopPlanView";
import { tr } from "../i18n";
import { PageTitle } from "./pageTitle";
import { Icon } from "./icons";
import { Missing, Notes, StoreSections, Total } from "./shopPlanParts";

type Mode = "atMost" | "chosen";

function Empty(p: { why: PlanEmpty; onStores: () => void }) {
  const text = {
    noStores: "shopPlanEmptyStores",
    noPrices: "shopPlanEmptyPrices",
    noItems: "shopPlanEmptyItems",
  } as const;
  return (
    <div class="rz-leer rz-ek-leer">
      <span class="rz-leer-icon">
        <Icon n="wagen" large={30} />
      </span>
      <p>{tr(text[p.why])}</p>
      {p.why !== "noItems" && (
        <button type="button" class="rz-knopf" onClick={p.onStores}>
          {tr("storesLink")}
        </button>
      )}
    </div>
  );
}

function Controls(p: {
  mode: Mode;
  onMode: (m: Mode) => void;
  max: number;
  stores: { id: string; name: string }[];
  chosen: string[];
  onToggle: (id: string) => void;
}) {
  const modes: [Mode, string][] = [
    ["atMost", tr("shopPlanModeBest", { n: p.max })],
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
      {p.mode === "chosen" && (
        <fieldset class="rz-sp-laeden">
          <legend class="rz-leise">{tr("shopPlanPick")}</legend>
          {p.stores.map((s) => (
            <label key={s.id} class="rz-haken-zeile rz-sp-wahl">
              <input type="checkbox" checked={p.chosen.includes(s.id)} onChange={() => p.onToggle(s.id)} />
              {s.name}
            </label>
          ))}
          {p.chosen.length === 0 && <p class="rz-leise">{tr("shopPlanPickNone")}</p>}
        </fieldset>
      )}
    </div>
  );
}

export function ShopPlanPage(p: {
  /** Text of the shopping list note and of the Stores note ("" without a note). */
  shopping: string;
  stores: string;
  settings: Settings;
  onStores: () => void;
  onBack: () => void;
}) {
  const [mode, setMode] = useState<Mode>("atMost");
  // Until the user picks, every store is used; a store that is gone from the note is dropped.
  const [picked, setPicked] = useState<string[] | null>(null);
  const today = todayIso();
  const input = useMemo(() => planInput(p.shopping, p.stores), [p.shopping, p.stores]);
  const settings = shopSettingsOf(p.settings);
  const ids = input.stores.map((s) => s.id);
  const chosen = (picked ?? ids).filter((id) => ids.includes(id));
  const why = planEmpty(input);
  const key = JSON.stringify([settings, today, mode, chosen]);
  const view = useMemo(
    () => (why ? null : planView(runPlan(input, { today, mode, chosen, settings }), input)),
    [input, key],
  );
  const toggle = (id: string) => setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  return (
    <div class="rz-uebersicht rz-einkauf rz-sp" role="region" aria-labelledby="rz-titel">
      <PageTitle title={tr("shopPlanTitle")} onBack={p.onBack} backAlways />
      {why ? (
        <Empty why={why} onStores={p.onStores} />
      ) : (
        <>
          <Controls
            mode={mode}
            onMode={setMode}
            max={settings.maxStores}
            stores={input.stores}
            chosen={chosen}
            onToggle={toggle}
          />
          {view && (
            <>
              <StoreSections stores={view.stores} />
              <Total view={view} />
              <Missing items={view.missing} />
              <Notes view={view} />
            </>
          )}
        </>
      )}
    </div>
  );
}
