// Why a choice by hand (#659) names a store the planner may not use (#690): the cause the page names beside the choice. A choice for a store that is not among the stores the planner may use
// never forces anything. The cause is read with the planner's own predicates (`switchedOff`, `regionExcludes`, the search state, `candidateByRuleThree` of src/chainPlanInput.ts), not a second
// imitation of them. Pure. Tested in tests/pinCauses.test.ts, one test per branch.
import { switchedOff, type ChainKeyer } from "./chainKeys";
import { regionExcludes } from "./chainCandidates";
import { candidateByRuleThree, type CandidateContext } from "./chainPlanInput";
import { chainOf } from "./chains";
import type { Place } from "./storesPlace";

/**
 * `unknown`: no chain or store of that name. `off`: all its stores are set to "no". `region`: the region rule rules the chain out for the place. `outside`: it has stores, none in use (outside the
 * radius, or without a position). `searchFailed`: the search failed and the chain stays out anyway. `searchNone`: a complete search found no store. `noPrices`: a chain that needs a store and has
 * no recent note of its own fetch. `noStore`: no store in the Stores note and no search yet. `other`: none of these.
 */
export type PinCause =
  "unknown" | "off" | "region" | "outside" | "searchFailed" | "searchNone" | "noPrices" | "noStore" | "other";

export interface PinWhy {
  cause: PinCause;
  /** The id of the chain, when the name stands for one. */
  chain?: string;
}

/** What the cause needs besides the note: the place, whether the minimum input is there (`needsInput`) and the planner's context (search states, headers, today). */
export interface PinCauseContext {
  place: Place;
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
  if (c) return c.used === 0 ? (state === "failed" ? "searchFailed" : "outside") : "other";
  if (candidateByRuleThree(keyer, id, at)) return "other";
  if (state === "none") return "searchNone";
  if (state === "failed") return chainOf(id)?.needsMarket ? "noPrices" : "searchFailed";
  return "noStore";
}
