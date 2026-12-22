// The state of "Where do you shop?" on the Stores page (issue #330): the typed place and what the lookup gave, the ticked chains, the notice of the
// first search, the search itself with its progress and result. The note stays the storage (place, radius and stops are read from its text);
// this hook only runs the taps. Nothing is sent before a tap: `lookup` and `search` are called by buttons, `search` first shows the notice once per
// device. Part of the UI from src/ui/nearBlock.tsx (Preact).
import { useRef, useState } from "preact/hooks";
import type { ChainId } from "../chains/types";
import { townOfCandidate, type GeoCandidate } from "../geocode";
import type { Key } from "../i18n";
import type { NearApi } from "../nearApi";
import { isMarketSearch, startTicked } from "../nearOwn";
import type { FailReason } from "../radiusSearch";
import type { RadiusResult } from "../radiusService";
import { postcodeOf } from "../chainCandidates";
import type { Place } from "../storesPlace";

/** A message under the place field or the search button: a string key and, for a failure, why. */
export interface Message {
  key: Key;
  reason?: FailReason;
}

/** The place: the typed text, the lookup with its candidates and messages, picking one, the radius chips. One request at a time (`busy`). */
function usePlace(api: NearApi, place: Place, busy: { current: boolean }) {
  const [typed, setTyped] = useState(place.text ?? "");
  const [looking, setLooking] = useState(false);
  const [candidates, setCandidates] = useState<GeoCandidate[]>([]);
  const [offline, setOffline] = useState(false);
  const [says, setSays] = useState<Message | null>(null);
  /** The rows of earlier places the last change of place or radius took out of the note (#689). */
  const [pruned, setPruned] = useState(0);

  const lookup = async () => {
    if (busy.current) return;
    if (!typed.trim()) return setSays({ key: "nearPlaceNeedText" });
    busy.current = true;
    setLooking(true);
    setCandidates([]);
    setSays(null);
    try {
      const r = await api.geocode(typed);
      if (r.status === "found") {
        setCandidates(r.candidates);
        setOffline(!!r.offline);
      } else if (r.status === "none") setSays({ key: "nearPlaceNone" });
      else if (r.status === "busy") setSays({ key: "nearPlaceBusy" });
      else setSays({ key: "nearPlaceFailed", reason: r.reason ?? "error" });
    } finally {
      busy.current = false;
      setLooking(false);
    }
  };

  const pick = async (c: GeoCandidate) => {
    if (busy.current) return;
    // The postcode is saved with the place (#645): the hit's own, else a five digit one the user typed; none removes an older one. Nothing finer.
    const zip = c.postcode ?? postcodeOf(typed);
    const r = await api.setPlace({
      text: c.label,
      coords: { lat: c.lat, lng: c.lng },
      postcode: zip ?? null,
      town: townOfCandidate(c) ?? null,
    });
    if (!r.written) return setSays({ key: "nearPlaceSaveFailed" });
    setPruned(r.pruned ?? 0);
    setCandidates([]);
    setOffline(false);
    setSays(null);
    setTyped(c.label);
  };

  const setRadius = async (km: number) => {
    if (busy.current) return;
    const r = await api.setPlace({ radius: km });
    if (!r.written) setSays({ key: "nearPlaceSaveFailed" });
    else setPruned(r.pruned ?? 0);
  };
  /** A search starts: the candidates of an earlier lookup are for a place the search no longer runs for. */
  const forget = () => {
    setPruned(0);
    setCandidates([]);
    setOffline(false);
  };
  return { typed, setTyped, looking, lookup, candidates, offline, placeSays: says, pruned, pick, setRadius, forget };
}

/** The search: the ticked chains, the notice of the first one, the run with its progress and result. */
function useSearch(api: NearApi, place: Place, busy: { current: boolean }, onStart: () => void) {
  // REWE and EDEKA start ticked only where this device left them ticked (src/nearOwn.ts).
  const [ticked, setTicked] = useState<ChainId[]>(() => startTicked(api.ownState()));
  const [asking, setAsking] = useState<ChainId | "">("");
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<RadiusResult | null>(null);
  const [says, setSays] = useState<Message | null>(null);
  const [notice, setNotice] = useState(false);
  /** Counts the searches started, so the page can react to a start even when it ends before the next draw. */
  const [runs, setRuns] = useState(0);

  const run = async () => {
    if (busy.current || !place.coords) return;
    busy.current = true;
    onStart();
    setRuns((n) => n + 1);
    setSearching(true);
    setResult(null);
    setSays(null);
    try {
      const r = await api.search(
        {
          home: place.coords,
          radius: place.radius,
          chains: ticked,
          place: {
            ...(place.postcode ? { postcode: place.postcode } : {}),
            ...(place.town ? { town: place.town } : {}),
            ...(place.text ? { text: place.text } : {}),
          },
        },
        setAsking,
      );
      setResult(r);
      if (r.status === "busy") setSays({ key: "nearStatusBusy" });
      else if (r.status === "cancelled") setSays({ key: "nearStatusCancelled" });
      else if (r.status === "invalid") setSays({ key: "nearStatusInvalid" });
      else if (r.status === "writeFailed") setSays({ key: "nearStatusWriteFailed" });
    } finally {
      busy.current = false;
      setSearching(false);
      setAsking("");
    }
  };

  /** The tap on "Search stores nearby": checks the input, asks for the notice once per device, then searches. */
  const search = async () => {
    if (busy.current || notice) return;
    if (!place.coords) return setSays({ key: "nearNeedPlace" });
    if (!ticked.length) return setSays({ key: "nearNeedChain" });
    setSays(null);
    if (!api.confirmed()) return setNotice(true);
    await run();
  };

  const accept = async () => {
    api.confirm();
    setNotice(false);
    await run();
  };

  /** A tick holds at once; REWE and EDEKA are remembered on this device (the tap on the search is the consent, #661). */
  const toggle = (id: ChainId) => {
    const on = !ticked.includes(id);
    if (isMarketSearch(id)) api.setOwn(id, on);
    setTicked((t) => (on ? [...t, id] : t.filter((x) => x !== id)));
  };
  return {
    ticked,
    toggle,
    asking,
    searching,
    runs,
    result,
    says,
    notice,
    search,
    accept,
    decline: () => setNotice(false),
  };
}

export function useNear(api: NearApi, place: Place) {
  const busy = useRef(false);
  const placeState = usePlace(api, place, busy);
  return { ...placeState, ...useSearch(api, place, busy, placeState.forget) };
}
export type Near = ReturnType<typeof useNear>;
