// The one-time line about the Lidl flyer (ADR 0012 D13, #676): the flyer (about 70 to 85 MB a week) comes with the normal price fetch now, and a device that
// confirmed the first-run notice before that change was not told its size. This says whether a run is the one that reads the flyer, so the bar names the
// size once; the service remembers on the device that it did (src/fetchDevice.ts). Reads notes only, no request. Pure, no Obsidian. Tested in tests/fetchLidlNote.test.ts.

import { noteKind } from "./chainNotes";
import type { ChainTarget } from "./chainUse";
import { currentCatalog } from "./fetchMerge";
import { planStore } from "./fetchPlan";
import { ownValue } from "./ownKeys";

/** Does a run with these targets read the big flyer (a Lidl target that is ready, writable and has its offers due, or forced)? */
export function lidlNoteDue(
  targets: readonly ChainTarget[],
  texts: Record<string, string | undefined>,
  today: string,
  force: boolean,
  migrate: ReadonlySet<string> = new Set(),
): boolean {
  return targets.some((t) => {
    if (!t.chain?.large || t.status !== "ready" || t.reference || migrate.has(t.id)) return false;
    const note = ownValue(texts, t.id) ?? "";
    if (["foreign", "old"].includes(noteKind(note))) return false;
    return planStore(t.chain, currentCatalog(note, t.chain, t.market), [], today, { force }).offers;
  });
}
