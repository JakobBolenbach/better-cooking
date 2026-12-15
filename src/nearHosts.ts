// The servers a store search asks, for the note before the first search (issue #330, ADR 0012 D3 and D5). Derived from what `RadiusReader`
// reads (src/radiusRead.ts), not from the hosts of the price fetch: the ticked chains, the lists of Penny, Aldi Nord and Fristo that Kaufland,
// Lidl and Globus read as a town index even when those are not ticked, Overpass only for Aldi Süd and Photon only for Globus; REWE and EDEKA ask their own market search. Pure; tested in
// tests/nearHosts.test.ts.

import { CHAINS } from "./chains";
import { HOST as ALDI_NORD } from "./chains/aldiNordData";
import { HOST as EDEKA } from "./chains/edekaData";
import { HOST as REWE } from "./chains/reweData";
import { HOST as FRISTO } from "./chains/fristoData";
import { HOST_PRODUKTE, HOST_WWW } from "./chains/globusData";
import { HOST as KAUFLAND } from "./chains/kauflandData";
import { HOST as LIDL } from "./chains/lidlMarkets";
import { HOST as PENNY } from "./chains/penny";
import type { ChainId } from "./chains/types";
import { OVERPASS, PHOTON_HOST } from "./geocode";

export interface SearchHost {
  /** What the entry is for: a chain's name, or the service ("Photon", "Overpass"). */
  name: string;
  hosts: string[];
}

/** The lists read as a town index (and as the search itself for their own chain). */
const INDEX: readonly { id: ChainId; host: string }[] = [
  { id: "penny", host: PENNY },
  { id: "aldi-nord", host: ALDI_NORD },
  { id: "fristo", host: FRISTO },
];
/** Chains whose search needs the town index. */
const NEEDS_INDEX: readonly ChainId[] = ["kaufland", "lidl", "globus"];
const OWN: Partial<Record<ChainId, string[]>> = {
  kaufland: [KAUFLAND],
  lidl: [LIDL],
  globus: [HOST_WWW, HOST_PRODUKTE],
  // REWE and EDEKA are asked by postcode (#645): one request each to their market search.
  edeka: [EDEKA],
  rewe: [REWE],
};

/** The servers a search of these ticked chains asks, in the order of the chain list, each host once. */
export function searchHosts(ticked: readonly ChainId[]): SearchHost[] {
  const on = new Set(ticked);
  const index = NEEDS_INDEX.some((id) => on.has(id));
  const out: SearchHost[] = [];
  for (const c of CHAINS) {
    const asked = on.has(c.id);
    const asIndex = index && INDEX.some((i) => i.id === c.id);
    const own = INDEX.find((i) => i.id === c.id)?.host;
    const hosts = [...(own && (asked || asIndex) ? [own] : []), ...(asked ? (OWN[c.id] ?? []) : [])];
    if (hosts.length) out.push({ name: c.name, hosts });
  }
  if (on.has("aldi-sued")) out.push({ name: "Overpass", hosts: [OVERPASS] });
  if (on.has("globus")) out.push({ name: "Photon", hosts: [PHOTON_HOST] });
  return out;
}
