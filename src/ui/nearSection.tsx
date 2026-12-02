// "Where do you shop?" with the result of the search and the stops list, as one part of the page "Stores & prices" (issue #330): the state of the
// taps (src/ui/useNear.ts), the block (src/ui/nearBlock.tsx), the result (src/ui/nearResult.tsx) and the stops with the map
// (src/ui/nearStops.tsx). Place, radius and stops are read from the text of the Stores note, so what is shown is what the note holds. The hint
// for a plan without place and store sits on top. Part of the UI from src/ui/storesPage.tsx (Preact).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { PricesApi } from "../fetchProgress";
import { needsInput, placeOfText } from "../nearHint";
import type { NearApi } from "../nearApi";
import { stopGroups } from "../nearView";
import type { StoresEdit } from "../storesEdit";
import { NearBlock } from "./nearBlock";
import { NearResult } from "./nearResult";
import { NearStops } from "./nearStops";
import { NeedsInputHint } from "./needsInputHint";
import type { StoresResult } from "./storesUi";
import { useNear } from "./useNear";

/** Is a price fetch on? Drawn again when it starts or ends. */
function useFetching(api?: PricesApi): boolean {
  const [, tick] = useState(0);
  useEffect(() => api?.subscribe(() => tick((n) => n + 1)), [api]);
  return api?.state().running ?? false;
}

export function NearSection(p: {
  api: NearApi;
  /** Text of the Stores note ("" without a note). */
  text: string;
  onEdit: (edit: StoresEdit) => Promise<StoresResult>;
  prices?: PricesApi;
  /** The plan page's hint button asked to start here: the place field is focused once. */
  focus: boolean;
  onFocused: () => void;
  announce: (text: string) => void;
}) {
  const place = useMemo(() => placeOfText(p.text), [p.text]);
  const near = useNear(p.api, place);
  const root = useRef<HTMLDivElement>(null);
  const fetching = useFetching(p.prices);
  const groups = useMemo(() => stopGroups(p.text, place.coords, place.radius), [p.text, place.coords, place.radius]);
  const lacking = useMemo(() => needsInput(p.text), [p.text]);
  const [adding, setAdding] = useState(false);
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
  const addAnyway = async (chain: string) => {
    setAdding(true);
    try {
      await p.onEdit({ kind: "addChainStop", chain });
    } finally {
      setAdding(false);
    }
  };
  return (
    <div ref={root}>
      {lacking && <NeedsInputHint onNear={goHere} />}
      <NearBlock place={place} near={near} fetching={fetching} onCancel={() => p.api.cancel()}>
        {near.result && (
          <NearResult result={near.result} groups={groups} busy={adding} onAdd={(c) => void addAnyway(c)} />
        )}
      </NearBlock>
      <NearStops
        api={p.api}
        text={p.text}
        home={place.coords}
        radius={place.radius}
        onEdit={p.onEdit}
        announce={p.announce}
      />
    </div>
  );
}
