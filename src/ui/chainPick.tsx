// The market block under "Where do you shop?" for EDEKA (ADR 0012 "Amended 05.12.2026: EDEKA offers (owner decision)") and REWE (ADR 0018): the chain has no list of its
// markets, so the user types a postcode (EDEKA also a place; the field starts with the postcode of the place already given), one tap asks the market search of the chain's
// site, and a tap on a result adds that market as a stop of the Stores note. The honest sentence about the chain's terms stands above the field and the button. Nothing is
// sent before the tap on the search button. One component for both chains (`PickSpec`, src/pickSpec.ts). Part of the UI from src/ui/nearSection.tsx (Preact).
import { useEffect, useRef, useState } from "preact/hooks";
import type { ChainSearch } from "../findStores";
import type { Market } from "../chains/types";
import { pickAddEdit, pickAdded, pickSays, pickStart } from "../pickView";
import { EDEKA_PICK, REWE_PICK, type PickSpec } from "../pickSpec";
import { tr } from "../i18n";
import type { NearApi } from "../nearApi";
import type { StoresEdit } from "../storesEdit";
import { Field } from "./storesFields";
import type { NearEdit } from "./useNearEdit";

/** The state of the block: the typed text, the search and its result. One search at a time. */
function usePick(spec: PickSpec, api: NearApi, placeText: string | undefined) {
  const [typed, setTyped] = useState(pickStart(placeText));
  // The field follows the postcode of the place until the user types in it.
  const edited = useRef(false);
  useEffect(() => {
    if (!edited.current) setTyped(pickStart(placeText));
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
      setResult(await (spec.name === "rewe" ? api.findRewe(typed) : api.findEdeka(typed)));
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

/** The `data-` attribute of the block: `data-edeka-search`, `data-rewe`, ... (what the tests and the e2e run find the parts by). */
const attr = (spec: PickSpec, suffix: string, value = ""): Record<string, string> => ({
  [`data-${spec.name}${suffix}`]: value,
});

function Results(p: { spec: PickSpec; markets: Market[]; text: string; busy: boolean; onPick: (m: Market) => void }) {
  const k = p.spec.keys;
  return (
    <div class="rz-near-treffer" role="group" aria-label={tr(k.pick)} {...attr(p.spec, "-results")}>
      <p class="rz-leise">{tr(k.pick)}</p>
      <ul>
        {p.markets.map((m) => {
          const added = pickAdded(p.spec, p.text, m);
          return (
            <li key={m.id}>
              <button
                type="button"
                class="rz-knopf"
                {...attr(p.spec, "-market", m.id)}
                aria-disabled={added || p.busy}
                aria-label={tr(added ? k.addedLabel : k.choose, { name: m.label })}
                onClick={() => !added && p.onPick(m)}
              >
                {added ? `${tr(k.added)} ` : ""}
                {m.label}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ChainPick(p: {
  spec: PickSpec;
  api: NearApi;
  /** Text of the Stores note ("" without a note). */
  text: string;
  placeText: string | undefined;
  edit: NearEdit;
  /** Another request is on (a store search or a price fetch): the button waits. */
  locked: boolean;
}) {
  const { spec } = p;
  const k = spec.keys;
  const e = usePick(spec, p.api, p.placeText);
  const says = e.result ? pickSays(spec, e.result.status, e.result.skipped) : undefined;
  const pick = (m: Market) => {
    const edit: StoresEdit = pickAddEdit(spec, p.text, m);
    void p.edit.run(edit, tr(k.done, { name: m.name ?? m.label }));
  };
  const id = `rz-${spec.name}`;
  // A phone does not search REWE's markets (the cookie check has not run there, ADR 0018 choice 7): the block says so and sends nothing.
  if (spec.name === "rewe" && !p.api.reweOffered() && k.notHere)
    return (
      <section class="rz-near" id={id} aria-labelledby={`${id}-titel`} {...attr(spec, "")}>
        <h2 id={`${id}-titel`} class="rz-setup-unter">
          {tr(k.title)}
        </h2>
        <p class="rz-hinweis" {...attr(spec, "-not-here")}>
          {tr(k.notHere)}
        </p>
      </section>
    );
  return (
    <section class="rz-near" id={id} aria-labelledby={`${id}-titel`} {...attr(spec, "")}>
      <h2 id={`${id}-titel`} class="rz-setup-unter">
        {tr(k.title)}
      </h2>
      <p class="rz-leise">{tr(k.intro)}</p>
      <p class="rz-hinweis" {...attr(spec, "-info")}>
        {tr(k.info)}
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
          id={`${id}-suche`}
          label={tr(k.label)}
          value={e.typed}
          onInput={e.setTyped}
          hint={tr(k.sent)}
          error={e.needText ? tr(k.needText) : undefined}
        />
        <div class="rz-la-knoepfe">
          <button type="submit" class="rz-knopf" {...attr(spec, "-search")} aria-disabled={e.looking || p.locked}>
            {tr(k.search)}
          </button>
        </div>
      </form>
      {e.looking && (
        <p class="rz-leise" role="status">
          {tr(k.searching)}
        </p>
      )}
      {says && (
        <p class="rz-hinweis" role="status" {...attr(spec, "-says")}>
          {tr(says, { n: e.result?.skipped ?? 0 })}
        </p>
      )}
      {e.result?.status === "found" && (
        <Results spec={spec} markets={e.result.markets} text={p.text} busy={p.edit.busy} onPick={pick} />
      )}
    </section>
  );
}

type BlockProps = Omit<Parameters<typeof ChainPick>[0], "spec">;

export const EdekaPick = (p: BlockProps) => <ChainPick spec={EDEKA_PICK} {...p} />;
export const RewePick = (p: BlockProps) => <ChainPick spec={REWE_PICK} {...p} />;
