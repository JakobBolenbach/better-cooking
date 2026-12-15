// The chains the plugin can fetch from (issue #238, ADR 0012): one registry for the fetch run and the store editor. A chain is named in the
// Stores note by its slug (`- Chain: aldi-nord`, what the plugin writes); `readLabel` accepts letters, digits, spaces and hyphens, and `chainOf` reads
// the spellings a person might write (case, spaces, a missing hyphen: "Aldi Nord", "PENNY"). The bare "aldi" is not one: Aldi Nord and Aldi Süd are two chains ("Aldi Süd", "Aldi Sued", "aldi-sued" all name the second). A slug of a chain that is not built (Netto, dm ...) gives `undefined`: the store is "not available" and
// its prices stay by hand. Pure, no Obsidian, no network. Tested in tests/chains/index.test.ts.

import { aldiNord } from "./aldiNord";
import { aldiSued } from "./aldiSued";
import { edeka } from "./edeka";
import { fristo } from "./fristo";
import { globus } from "./globus";
import { kaufland } from "./kaufland";
import { lidl } from "./lidl";
import { penny } from "./penny";
import { rewe } from "./rewe";
import type { ChainId, ChainSource } from "./types";

/** The chains in the order the interface lists them. */
export const CHAINS: readonly ChainSource[] = [aldiNord, aldiSued, penny, kaufland, globus, fristo, lidl, edeka, rewe];

/** The chains the radius search reads and "Where do you shop?" lists as checkboxes: every chain with a list of its stores, and EDEKA and REWE, which have a search by postcode (`byPostcode`, owner decision 15.12.2026, #645). */
export const RADIUS_CHAINS: readonly ChainSource[] = CHAINS;

const spelled = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const ALIASES: Record<string, ChainId> = {
  aldinord: "aldi-nord",
  aldisued: "aldi-sued",
  aldisud: "aldi-sued",
  aldisd: "aldi-sued",
  penny: "penny",
  pennymarkt: "penny",
  kaufland: "kaufland",
  globus: "globus",
  fristo: "fristo",
  lidl: "lidl",
  edeka: "edeka",
  rewe: "rewe",
};

/** The chain a `- Chain:` value names, or undefined for none or one that is not built. */
export function chainOf(value: string | undefined): ChainSource | undefined {
  const id = ALIASES[spelled(value ?? "")];
  return id ? CHAINS.find((c) => c.id === id) : undefined;
}
