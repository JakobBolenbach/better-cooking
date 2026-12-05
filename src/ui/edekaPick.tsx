// The EDEKA block under "Where do you shop?" (ADR 0012 "Amended 05.12.2026: EDEKA offers (owner decision)"): EDEKA has no list of its markets, so the user types
// a postcode or place (the field starts with the postcode of the place already given), one tap asks the market search of www.edeka.de, and a tap on a result
// adds that market as a stop of the Stores note. The honest sentence about EDEKA's terms stands above the field and the button. Nothing is
// sent before the tap on "Search EDEKA markets". Part of the UI from src/ui/nearSection.tsx (Preact).
import { useEffect, useRef, useState } from "preact/hooks";
import type { ChainSearch } from "../findStores";
import type { Market } from "../chains/types";
import { edekaAddEdit, edekaAdded, edekaSays, edekaStart } from "../edekaView";
import { tr } from "../i18n";
import type { NearApi } from "../nearApi";
import type { StoresEdit } from "../storesEdit";
import { Field } from "./storesFields";
import type { NearEdit } from "./useNearEdit";

/** The state of the block: the typed text, the search and its result. One search at a time. */
function useEdeka(api: NearApi, placeText: string | undefined) {
  const [typed, setTyped] = useState(edekaStart(placeText));
  // The field follows the postcode of the place until the user types in it.
  const edited = useRef(false);
  useEffect(() => {
    if (!edited.current) setTyped(edekaStart(placeText));
  }, [placeText]);
  const [looking, setLooking] = useState(false);
  const [result, setResult] = useState<ChainSearch | null>(null);
  const [needText, setNeedText] = useState(false);
  const search = async () => {
    if (looking) return;
    setNeedText(!typed.trim());
    if (!typed.trim()) return;
    setLooking(true);
    setResult(null);
    try {
      setResult(await api.findEdeka(typed));
    } finally {
      setLooking(false);
    }
  };
  const type = (v: string) => {
    edited.current = true;
    setTyped(v);
  };
  return { typed, setTyped: type, looking, result, needText, search };
}

function Results(p: { markets: Market[]; text: string; busy: boolean; onPick: (m: Market) => void }) {
  return (
    <div class="rz-near-treffer" role="group" aria-label={tr("edekaPick")} data-edeka-results>
      <p class="rz-leise">{tr("edekaPick")}</p>
      <ul>
        {p.markets.map((m) => {
          const added = edekaAdded(p.text, m);
          return (
            <li key={m.id}>
              <button
                type="button"
                class="rz-knopf"
                data-edeka-market={m.id}
                aria-disabled={added || p.busy}
                aria-label={tr(added ? "edekaAddedLabel" : "edekaChooseLabel", { name: m.label })}
                onClick={() => !added && p.onPick(m)}
              >
                {added ? `${tr("edekaAdded")} ` : ""}
                {m.label}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function EdekaPick(p: {
  api: NearApi;
  /** Text of the Stores note ("" without a note). */
  text: string;
  placeText: string | undefined;
  edit: NearEdit;
  /** Another request is on (a store search or a price fetch): the button waits. */
  locked: boolean;
}) {
  const e = useEdeka(p.api, p.placeText);
  const says = e.result ? edekaSays(e.result.status, e.result.skipped) : undefined;
  const pick = (m: Market) => {
    const edit: StoresEdit = edekaAddEdit(p.text, m);
    void p.edit.run(edit, tr("edekaDone", { name: m.name ?? m.label }));
  };
  return (
    <section class="rz-near" id="rz-edeka" aria-labelledby="rz-edeka-titel" data-edeka>
      <h2 id="rz-edeka-titel" class="rz-setup-unter">
        {tr("edekaTitle")}
      </h2>
      <p class="rz-leise">{tr("edekaIntro")}</p>
      <p class="rz-hinweis" data-edeka-info>
        {tr("edekaInfo")}
      </p>
      <form
        class="rz-near-ort"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!p.locked) void e.search();
        }}
        noValidate
      >
        <Field
          id="rz-edeka-suche"
          label={tr("edekaLabel")}
          value={e.typed}
          onInput={e.setTyped}
          hint={tr("edekaSent")}
          error={e.needText ? tr("edekaNeedText") : undefined}
        />
        <div class="rz-la-knoepfe">
          <button type="submit" class="rz-knopf" data-edeka-search aria-disabled={e.looking || p.locked}>
            {tr("edekaSearch")}
          </button>
        </div>
      </form>
      {e.looking && (
        <p class="rz-leise" role="status">
          {tr("edekaSearching")}
        </p>
      )}
      {says && (
        <p class="rz-hinweis" role="status" data-edeka-says>
          {tr(says, { n: e.result?.skipped ?? 0 })}
        </p>
      )}
      {e.result?.status === "found" && (
        <Results markets={e.result.markets} text={p.text} busy={p.edit.busy} onPick={pick} />
      )}
    </section>
  );
}
