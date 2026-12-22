// Why a choice by hand (#659) names a store the planner may not use (#690): the cause the page names beside the choice. A choice for a store that is not among the stores the planner may use
// never forces anything. The cause is read with the planner's own predicates (`switchedOff`, `regionExcludes`, the search state, `candidateByRuleThree` of src/chainPlanInput.ts), not a second
// imitation of them. Pure. Tested in tests/pinCauses.test.ts, one test per branch.
import { switchedOff, type ChainKeyer } from "./chainKeys";
import { regionExcludes } from "./chainCandidates";
import { candidateByRuleThree, type CandidateContext } from "./chainPlanInput";
import { chainOf } from "./chains";
import { inRadius, stopChainId } from "./chainUse";
import type { Stop } from "./stops";
import type { Place } from "./storesPlace";

/**
 * `unknown`: no chain or store of that name. `off`: all its stores are set to "no". `region`: the region rule rules the chain out for the place. `outside`: it has stores, none in use, those with a position lie outside the radius. `noPlace`: its stores are set to auto and the Stores note has no place. `insideOff`: a store inside the radius is set to "no". `noCoords`: its stores have no position, so the radius cannot be checked. `searchFailed`: the search failed and the chain stays out anyway. `searchNone`: a complete search found no store. `noPrices`: a chain that needs a store and has
 * no recent note of its own fetch. `noStore`: no store in the Stores note and no search yet. `other`: none of these.
 */
export type PinCause =
  | "unknown"
  | "off"
  | "region"
  | "outside"
  | "noPlace"
  | "insideOff"
  | "noCoords"
  | "searchFailed"
  | "searchNone"
  | "noPrices"
  | "noStore"
  | "other";

export interface PinWhy {
  cause: PinCause;
  /** The id of the chain, when the name stands for one. */
  chain?: string;
}

/** What the cause needs besides the note: the place, whether the minimum input is there (`needsInput`) and the planner's context (search states, headers, today). */
export interface PinCauseContext {
  place: Place;
  /** The stops of the Stores note as the planner reads them (`planStops`). */
  stops: readonly Stop[];
  input: boolean;
  ctx: CandidateContext;
}

/** The cause per store name the items are chosen at (the names as `ShopItem.pin` holds them). */
export function pinCauses(stores: Iterable<string>, keyer: ChainKeyer, at: PinCauseContext): Record<string, PinWhy> {
  const out: Record<string, PinWhy> = {};
  for (const store of stores) {
    const ref = keyer.refOf(store);
    out[store] = ref ? { cause: causeOf(ref.id, keyer, at), chain: ref.id } : { cause: "unknown" };
  }
  return out;
}

function causeOf(id: string, keyer: ChainKeyer, at: PinCauseContext): PinCause {
  const c = keyer.chains.get(id);
  const state = at.ctx.searches?.[id];
  if (switchedOff(keyer, id)) return "off";
  if (regionExcludes(id, at.place)) return "region";
  if (c) return c.used === 0 ? (state === "failed" ? "searchFailed" : unusedCause(id, at)) : "other";
  if (candidateByRuleThree(keyer, id, at)) return "other";
  if (state === "none") return "searchNone";
  if (state === "failed") return chainOf(id)?.needsMarket ? "noPrices" : "searchFailed";
  return "noStore";
}

/** A chain with stores and none in use: what keeps them out, told by the stops themselves (`inRadius` is the planner's own measure of the radius). */
function unusedCause(id: string, at: PinCauseContext): PinCause {
  const mine = at.stops.filter((s) => stopChainId(s) === id);
  if (mine.some((s) => s.use === "no" && inRadius(s, at.place))) return "insideOff";
  const auto = mine.filter((s) => s.use !== "no");
  if (!at.place.coords && auto.length > 0) return "noPlace";
  if (auto.length > 0 && auto.every((s) => s.lat === undefined || s.lng === undefined)) return "noCoords";
  return "outside";
}
