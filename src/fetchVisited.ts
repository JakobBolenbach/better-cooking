// The visited markets a run works with (ADR 0012 D1 as amended 14.12.2026, #628): the ones the page's plan gave with the request (the plan the user sees), else
// the default plan's (src/visitedMarkets.ts). One place for the run, the question before the big download and the bars.

import type { FetchHost } from "./fetchHost";
import { defaultVisited } from "./visitedMarkets";

export type Visited = Readonly<Record<string, string>>;

export function visitedOf(
  host: Pick<FetchHost, "shopSettings" | "searchRecord">,
  given: Visited | undefined,
  shopping: string,
  storesText: string,
  catalogs: Record<string, string | undefined>,
  day: string,
): Visited {
  return (
    given ??
    defaultVisited(shopping, storesText, {
      catalogs,
      today: day,
      searchRecord: host.searchRecord?.(),
      settings: host.shopSettings?.(),
    })
  );
}
