// The size of the big download before the question (issue #238, ADR 0012 D13 "Checks before the download"): the first tap of the Lidl button reads the
// small documents (overview and flyer JSON) of the one chain it is about, and the question then names the size the flyer states, with the store and the
// flyer. A flyer that states none, one over the cap, one that is spent for today and the lack of a flyer are said before anything big is asked for. Pure
// apart from the fetch it is given. Tests: tests/fetchLargeSize.test.ts.

import type { ChainTarget } from "./chainUse";
import type { LargeSize } from "./fetchProgress";
import { verdict, type Ledger } from "./largeBudget";
import type { Get, ChainSource } from "./chains/types";

const MB = 1_000_000;

/** What the question names for one chain of a big-download kind; `getFor` gives the chain's guarded fetch. */
export async function largeSizeOf(
  target: ChainTarget,
  getFor: (chain: ChainSource) => Get,
  ledger: Ledger,
): Promise<LargeSize> {
  const { chain } = target;
  const size = chain?.large?.size;
  if (!chain || target.status !== "ready" || !size) return { kind: "none" };
  const found = await size(target.market, getFor(chain), ledger.today);
  if (found.kind !== "size") return { kind: found.kind };
  const v = verdict(ledger.read(), found.file, ledger.today);
  if (!v.ok) return { kind: "spent", why: v.why };
  return {
    kind: "size",
    mb: Math.max(1, Math.round(found.bytes / MB)),
    second: v.second,
    store: target.id,
    slug: found.slug,
  };
}
