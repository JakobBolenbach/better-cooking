// The first run of a chain writes the regions the device's store search found into the note it creates (#402): the wiring of
// ChainTarget.found through commitChain into the header (the header itself is tested in tests/fetchMergeLidl.test.ts).
import { describe, expect, it } from "vitest";
import { chainTargets } from "../src/chainUse";
import { chainOf } from "../src/chains";
import { commitChain, type StepDeps } from "../src/fetchChainStep";
import type { ChainRun } from "../src/fetchMerge";
import { parseCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";

const STORES =
  "---\nplace: Köln\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Lidl | Lidl Nah | x | 50.95000, 6.96000 | DE90001 | auto |\n| Lidl | Lidl Mitte | y | 50.98000, 6.99000 | DE90002 | auto |\n";
const found = {
  lidl: [
    { id: "DE90001", region: "901" },
    { id: "DE90002", region: "902" },
  ],
};

describe("commitChain with the regions a store search found", () => {
  it("the note it creates lists the region of every Lidl store of the search, not only the market of the run", async () => {
    const [target] = chainTargets(STORES, {}, "2026-12-08", false, {}, found);
    const run: ChainRun = {
      chain: chainOf("lidl")!,
      market: target.market,
      today: "2026-12-08",
      stamp: "2026-12-08T10:00",
      wanted: [],
      offers: { status: "changed", products: [], urls: [], note: "Lidl: no offer" },
    };
    let written = "";
    const d = {
      closed: () => false,
      host: {
        catalogs: {
          update: async (_chain: unknown, fn: (before: string) => { text?: string } & object) => {
            written = formatCatalog(fn("") as never, "Lidl", "en");
            return "written";
          },
        },
      },
    } as unknown as StepDeps;
    await commitChain(d, target, "", run);
    const r = parseCatalog(written);
    expect(r.ok && r.catalog.header.regions).toEqual([
      { id: "DE90002", region: "902" },
      { id: "DE90001", region: "901" },
    ]);
  });
});
