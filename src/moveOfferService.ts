// Tells the user about the move command (ADR 0015, Engineer choice 6) at start: the rules are src/moveOffer.ts. Moves nothing.
import { Notice } from "obsidian";
import type BetterCookingPlugin from "./main";
import { tr } from "./i18n";
import { LOCAL_KEYS } from "./localKeys";
import { localStore } from "./localStore";
import { offerOf } from "./moveOffer";

/** Notes in two places each session, the offer once per device. */
export async function offerMove(p: BetterCookingPlugin) {
  const seen = localStore(p.app, LOCAL_KEYS.moveOffered);
  const plan = await p.mover.plan();
  const offer = offerOf({
    layout: p.lists.layout.current(),
    treeHasNotes: p.lists.layout.treeHasNotes(),
    offered: !!seen.load(),
    hasMoves: plan.items.some((m) => !m.collision),
  });
  if (!offer) return;
  new Notice(tr(offer === "offer" ? "moveOffer" : "moveTwoPlaces"), 12000);
  if (offer === "offer") seen.save("1");
}
