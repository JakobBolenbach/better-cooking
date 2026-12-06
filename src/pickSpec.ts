// The two chains whose market the user picks in a block of "Where do you shop?" because they publish no list of their markets (EDEKA: ADR 0012 "Amended 05.12.2026";
// REWE: ADR 0018): the chain, the texts of its block and the name its attributes carry. One block component and one view logic serve both (src/ui/chainPick.tsx,
// src/pickView.ts). Pure. The texts are in src/strings/nearDe.ts and nearEn.ts.

import { edeka } from "./chains/edeka";
import { rewe } from "./chains/rewe";
import type { ChainSource } from "./chains/types";
import type { Key } from "./i18n";

export interface PickSpec {
  chain: ChainSource;
  /** `edeka` or `rewe`: the ids and `data-` attributes of the block (`rz-edeka`, `data-edeka-search`). */
  name: "edeka" | "rewe";
  keys: {
    title: Key;
    intro: Key;
    info: Key;
    label: Key;
    sent: Key;
    search: Key;
    searching: Key;
    needText: Key;
    /** The chain is not offered on this device (a phone, REWE); undefined for a chain that is offered everywhere. */
    notHere?: Key;
    /** The typed text has no postcode (REWE's market selection takes only a postcode); same as `none` for EDEKA, which takes a place too. */
    needZip: Key;
    pick: Key;
    choose: Key;
    added: Key;
    addedLabel: Key;
    done: Key;
    none: Key;
    noneSkippedOne: Key;
    noneSkippedMany: Key;
    skippedOne: Key;
    skippedMany: Key;
  };
}

export const EDEKA_PICK: PickSpec = {
  chain: edeka,
  name: "edeka",
  keys: {
    title: "edekaTitle",
    intro: "edekaIntro",
    info: "edekaInfo",
    label: "edekaLabel",
    sent: "edekaSent",
    search: "edekaSearch",
    searching: "edekaSearching",
    needText: "edekaNeedText",
    needZip: "edekaNone",
    pick: "edekaPick",
    choose: "edekaChooseLabel",
    added: "edekaAdded",
    addedLabel: "edekaAddedLabel",
    done: "edekaDone",
    none: "edekaNone",
    noneSkippedOne: "edekaNoneSkippedOne",
    noneSkippedMany: "edekaNoneSkippedMany",
    skippedOne: "edekaSkippedOne",
    skippedMany: "edekaSkippedMany",
  },
};

export const REWE_PICK: PickSpec = {
  chain: rewe,
  name: "rewe",
  keys: {
    title: "reweTitle",
    intro: "reweIntro",
    info: "reweInfo",
    label: "reweLabel",
    sent: "reweSent",
    search: "reweSearch",
    searching: "reweSearching",
    needText: "reweNeedText",
    needZip: "reweNeedZip",
    notHere: "reweNotHere",
    pick: "rewePick",
    choose: "reweChooseLabel",
    added: "reweAdded",
    addedLabel: "reweAddedLabel",
    done: "reweDone",
    none: "reweNone",
    noneSkippedOne: "reweNoneSkippedOne",
    noneSkippedMany: "reweNoneSkippedMany",
    skippedOne: "reweSkippedOne",
    skippedMany: "reweSkippedMany",
  },
};
