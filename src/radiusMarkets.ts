// REWE and EDEKA in the radius search (owner decision 15.12.2026, #645; ADR 0012 D5 and ADR 0018, both amended): the two chains publish no list of their markets, only a
// search by postcode (REWE) or by postcode or place (EDEKA). One request each per search, with the postcode of the place (EDEKA: the place text when the place has no
// postcode); the markets of the answer with coordinates go on like the stores of a list (the radius filter, nearest first and the cap per chain are `buildOutcome`, src/radiusSearch.ts).
// The answer names only the markets around the postcode, so the reading carries the hint `postcodeOnly`: a result without a market is "none found", never "none there". Pure
// apart from the injected `get`. Tests: tests/radiusMarkets.test.ts.

import { postcodeOf } from "./chainCandidates";
import type { ChainSource, Get } from "./chains/types";
import type { ChainRead } from "./radiusSearch";

/** What the search knows of the place for these chains: the postcode as saved with the place, and the place text. */
export interface PlaceQuery {
  postcode?: string;
  /** The town saved with the place (the lookup's city). */
  town?: string;
  text?: string;
}

/** The postcode of a place: a five digit postcode in the place text ("50667 Köln", what the user sees) wins over the saved one; undefined when there is none. */
export const zipOfPlace = (place: PlaceQuery): string | undefined =>
  postcodeOf(place.text) ?? (place.postcode && /^\d{5}$/.test(place.postcode) ? place.postcode : undefined);

/**
 * The town for EDEKA without a postcode, from an older note that saved none: the place text only when it is one plain name ("Köln"), so no street, no place of interest and no state
 * is ever sent. A text with a digit or a comma gives none; the town saved with the place (`PlaceQuery.town`) is taken first.
 */
export function townOfPlace(text: string | undefined): string | undefined {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  return t && t.length <= 60 && !/[\d,]/.test(t) ? t : undefined;
}

/**
 * The query a chain's market search takes for the place, or undefined when it cannot be asked: REWE takes only a five digit postcode; EDEKA a postcode, else the place text
 * (the town saved with the place while the place text names it, else a plain place text: `townOfPlace`).
 */
export function marketQuery(
  chain: Pick<ChainSource, "id">,
  place: PlaceQuery,
): { zip?: string; town?: string } | undefined {
  const zip = zipOfPlace(place);
  if (zip) return { zip };
  if (chain.id === "rewe") return undefined;
  // The saved town counts only while the place text still names it (the text is what the user sees; a text changed by hand must not send an old town).
  const saved =
    place.town && (place.text ?? "").toLowerCase().includes(place.town.toLowerCase()) ? place.town : undefined;
  const town = saved ?? townOfPlace(place.text);
  return town ? { town } : undefined;
}

/**
 * One request to the chain's market search. A place without what the chain needs gives the failure `noPostcode` and sends nothing. A refusal, a changed page, no connection
 * and the like are thrown by `get` / the parser and become the report's reason in the reader (`failReason`).
 */
export async function readMarkets(chain: ChainSource, place: PlaceQuery, get: Get): Promise<ChainRead> {
  const query = marketQuery(chain, place);
  if (!query || !chain.findMarkets) return { markets: [], error: "noPostcode" };
  const found = await chain.findMarkets(query, get);
  return { markets: found.markets, hints: ["postcodeOnly"] };
}
