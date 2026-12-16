// "Where do you shop?" with the result of the search and the stops list, as one part of the page "Stores & prices" (issue #330): the state of the
// taps (src/ui/useNear.ts), the block (src/ui/nearBlock.tsx), the result (src/ui/nearResult.tsx) and the stops with the map
// (src/ui/nearStops.tsx). Place, radius and stops are read from the text of the Stores note, so what is shown is what the note holds. The hint
// for a plan without place and store sits on top. Part of the UI from src/ui/storesPage.tsx (Preact).
import { useEffect, useMemo, useRef } from "preact/hooks";
import { needsInput, placeOfText } from "../nearHint";
import { CHAINS } from "../chains";
import type { NearApi } from "../nearApi";
import type { RegionsByChain } from "../searchState";
import { headersOf } from "../fetchMerge";
import { chainStopRow, lidlRegionHint, stopGroups } from "../nearView";
import type { StoresEdit } from "../storesEdit";
import { NearBlock } from "./nearBlock";
import { NearResult } from "./nearResult";
import { NearStops } from "./nearStops";
import { NeedsInputHint } from "./needsInputHint";
import type { StoresResult } from "./storesUi";
import { useNear } from "./useNear";
import { useNearEdit } from "./useNearEdit";
import { useGate } from "./useGate";
import { useSearchVersion, type SearchWatch } from "./useSearchVersion";
import { tr } from "../i18n";

/**
 * Where "Fix it" of a store that is not on the route leads: the first row of the chain that is not on the route (it has the help line of #633), else the chain's
 * group, else the list of stops.
 */
export function rowToFix(root: ParentNode | null, chain: string): HTMLElement | null {
  if (!root) return null;
  const q = (sel: string) => root.querySelector<HTMLElement>(sel);
  const list = q("[data-near-stops]");
  if (!chain) return list;
  const id = CSS.escape(chain);
  return q(`[data-stop-chain="${id}"][data-not-on-route]`) ?? q(`[data-stop-group="${id}"]`) ?? list;
}

export function NearSection(p: {
  api: NearApi;
  /** Text of the Stores note ("" without a note). */
  text: string;
  /** The text of the prices notes per chain id: Lidl's note knows the offer region of its stores. Unset: no note read. */
  catalogs?: Record<string, string>;
  /** The regions the device's store searches found for this place and radius (src/searchState.ts): a Lidl store with one needs no hint. Unset: none. */
  foundRegions?: (storesText: string) => RegionsByChain;
  /** The ids the device's last store search of this place and radius did not find, per chain (src/searchState.ts), for the reason of a row without position. Unset: none. */
  notFound?: (storesText: string) => Record<string, string[]>;
  /** Tells when the device's record of the searches changed (any search, not only this panel's, #610). */
  searchWatch?: SearchWatch;
  onEdit: (edit: StoresEdit) => Promise<StoresResult>;
  /** The plan page's hint button asked to start here: the place field is focused once. */
  focus: boolean;
  onFocused: () => void;
  /** The plan's "Fix it" asked for the row of a chain ("": the list of stops): scrolled to once (#660). Null: nothing asked. */
  focusChain?: string | null;
  onChainFocused?: () => void;
  announce: (text: string) => void;
}) {
  const place = useMemo(() => placeOfText(p.text), [p.text]);
  const near = useNear(p.api, place);
  const root = useRef<HTMLDivElement>(null);
  // The one source for "something else is on": whoever holds the gate (a fetch, a search of a panel that is gone) switches the buttons off and
  // names the reason (#300).
  const holder = useGate(p.api.requests);
  const groups = useMemo(() => stopGroups(p.text, place.coords, place.radius), [p.text, place.coords, place.radius]);
  const lidlRegion = useMemo(
    () => lidlRegionHint(p.text, headersOf({ lidl: p.catalogs?.lidl }).lidl, p.foundRegions?.(p.text)),
    [p.text, p.catalogs?.lidl, near.searching, near.runs],
  );
  const searchVersion = useSearchVersion(p.searchWatch);
  const notFound = useMemo(() => p.notFound?.(p.text) ?? {}, [p.text, searchVersion]);
  const lacking = useMemo(() => needsInput(p.text), [p.text]);
  const edit = useNearEdit(p.onEdit, p.announce);
  // A new search starts from a clean page: an earlier "tap once more" no longer fits.
  useEffect(() => {
    if (near.runs > 0) edit.clear();
  }, [near.runs]);
  const goHere = () => {
    const field = root.current?.querySelector<HTMLInputElement>("#rz-near-ort");
    field?.scrollIntoView({ block: "center" });
    field?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!p.focus) return;
    goHere();
    p.onFocused();
  }, [p.focus]);
  useEffect(() => {
    if (p.focusChain == null) return;
    const el = rowToFix(root.current, p.focusChain);
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
    p.onChainFocused?.();
  }, [p.focusChain]);
  /** "Add chain anyway": a row of the chain without position that is there but not `yes` is set to `yes`; else the row is added (ADR D5). */
  const addAnyway = (chain: string) => {
    const name = CHAINS.find((c) => c.id === chain)?.name ?? chain;
    const have = chainStopRow(groups, chain);
    const done = tr("nearAddedDone", { chain: name });
    if (have?.row) void edit.run({ kind: "stopUse", raw: have.row.raw, nth: have.row.nth, use: "yes" }, done);
    else void edit.run({ kind: "addChainStop", chain }, done);
  };
  return (
    <div ref={root}>
      {lacking && <NeedsInputHint onNear={goHere} />}
      <NearBlock place={place} near={near} holder={holder} onCancel={() => p.api.cancel()}>
        {near.result && <NearResult result={near.result} groups={groups} busy={edit.busy} onAdd={addAnyway} />}
      </NearBlock>
      {edit.said && (
        <p key={edit.times} class="rz-hinweis rz-hinweis-warn" role="alert" data-near-edit-said>
          {tr(edit.said)}
        </p>
      )}
      <NearStops
        api={p.api}
        text={p.text}
        groups={groups}
        home={place.coords}
        radius={place.radius}
        notFound={notFound}
        edit={edit}
        lidlRegion={lidlRegion}
      />
    </div>
  );
}
