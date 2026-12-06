// When the plugin tells about the move command (ADR 0015, Engineer choice 6): once per session if the old layout is used and the tree holds notes too
// (notes in two places), and once per device if there is something to move. Never moves anything. Pure, tests/moveOffer.test.ts.
import type { Layout } from "./layout";

export interface OfferFacts {
  layout: Layout;
  /** `Better Cooking/` holds a note. */
  treeHasNotes: boolean;
  /** The offer was shown on this device before (local storage). */
  offered: boolean;
  /** The plan of the command has a move that is not blocked. */
  hasMoves: boolean;
}

export type Offer = "twoPlaces" | "offer" | null;

export function offerOf(f: OfferFacts): Offer {
  if (f.layout !== "old") return null;
  if (f.treeHasNotes) return "twoPlaces";
  return !f.offered && f.hasMoves ? "offer" : null;
}
