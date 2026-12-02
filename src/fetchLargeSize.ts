// The size of the big download before the question (issue #238, ADR 0012 D13 "Checks before the download"): the first tap of the Lidl button reads the
// small documents (overview and flyer JSON) of the one store it is about, and the question then names the size the flyer states, with the store and the
// flyer. A flyer that states none, one over the cap, one that is spent for today and the lack of a flyer are said before anything big is asked for. Pure
// apart from the fetch it is given. Tests: tests/fetchLargeSize.test.ts.

import { targetOf } from "./fetchPlan";
import type { LargeSize } from "./fetchProgress";
import { verdict, type Ledger } from "./largeBudget";
import type { Get, ChainSource } from "./chains/types";
import type { StoreInfo } from "./storesNote";

const MB = 1_000_000;

/** What the question names for one store of a big-download chain; `getFor` gives the chain's guarded fetch. */
export async function largeSizeOf(
  store: StoreInfo,
  getFor: (chain: ChainSource) => Get,
  ledger: Ledger,
): Promise<LargeSize> {
  const t = targetOf(store);
  const size = t?.kind === "ready" ? t.chain.large?.size : undefined;
  if (t?.kind !== "ready" || !size) return { kind: "none" };
  const found = await size(t.market, getFor(t.chain), ledger.today);
  if (found.kind !== "size") return { kind: found.kind };
  const v = verdict(ledger.read(), found.file, ledger.today);
  if (!v.ok) return { kind: "spent", why: v.why };
  return {
    kind: "size",
    mb: Math.max(1, Math.round(found.bytes / MB)),
    second: v.second,
    store: store.id,
    slug: found.slug,
  };
}
