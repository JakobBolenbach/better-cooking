// Preview of "Find stores" (#238): a pretend search without network. "50667 Köln" finds markets for every chain, "Neustadt" is ambiguous at
// Penny, a postcode alone needs the town at Kaufland, "Halle" finds nothing at Globus, "Fehler" is a refusal at Globus. Each chain takes half
// a second, so the progress line and the cancel can be seen.
import type { Market } from "../src/chains/types";
import { failedOf, type ChainSearch } from "../src/findStores";
import type { FindStoresApi } from "../src/findStoresService";
import { chainOf } from "../src/chains";
import { FetchFailure } from "../src/chains/types";
import { NeedsTown } from "../src/chains/kauflandMarkets";

const markets = (chain: Market["chain"], label: string, region?: string): Market[] =>
  [1, 2, 3].map((n) => ({
    chain,
    id: `${chain === "globus" ? "koe/globus-" : ""}${4100 + n}`,
    label: `${label}, Beispielweg ${n}, 5066${n} Köln`,
    zip: `5066${n}`,
    town: "Köln",
    ...(region ? { region } : {}),
  }));

export function previewFinder(): FindStoresApi {
  let cancelled = false;
  return {
    cancel: () => void (cancelled = true),
    search: async (query, chains, onProgress) => {
      cancelled = false;
      const done: ChainSearch[] = [];
      for (const chain of chains) {
        onProgress({ asking: chain.id, done: [...done] });
        await new Promise((r) => window.setTimeout(r, 500));
        const town = (query.town ?? "").toLowerCase();
        let r: ChainSearch;
        if (cancelled) r = { chain, status: "cancelled", markets: [] };
        else if (chain.id === "penny" && town === "neustadt") r = { chain, status: "ambiguous", markets: [] };
        else if (chain.id === "kaufland" && !query.town) r = failedOf(chain, new NeedsTown("Kaufland"));
        else if (chain.id === "globus" && town === "halle") r = { chain, status: "none", markets: [] };
        else if (chain.id === "globus" && town === "fehler") r = failedOf(chain, new FetchFailure("blocked", "x"));
        else
          r = {
            chain,
            status: "found",
            markets: markets(
              chainOf(chain.id)!.id,
              chain.name === "Globus" ? "Globus Köln" : chain.name,
              chain.id === "penny" ? "12A-03-45" : undefined,
            ),
          };
        done.push(r);
      }
      onProgress({ asking: "", done: [...done] });
      return done;
    },
  };
}
