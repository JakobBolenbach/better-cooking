// English strings of "Find stores" on the page "Stores & prices" (#238, ADR 0012 "Markets"); added to src/strings/en.ts by src/i18n.ts.
import type { findDe } from "./findDe";

export const findEn: Record<keyof typeof findDe, string> = {
  findOpen: "Find stores",
  findOther: "Other store (prices by hand)",
  findTitle: "Find stores",
  findQuery: "Postcode or town",
  findQueryHint: "For example 50667 Köln. For Kaufland you need the town too.",
  findChains: "Chains",
  findSearch: "Search",
  findCancel: "Cancel",
  findClose: "Done",
  findAsking: "Searching {chain} …",
  findPrivacy:
    "When you search, Better Cooking downloads the store lists of the chains you ticked and searches them on your device. Postcode and town are not sent. The store list of Penny is about 4 MB, the site map of Kaufland about 1.5 MB. For Kaufland the pages of the stores in the town are read (up to 41 pages, about 41 seconds).",
  findFetching: "Prices are being fetched. You can search when that is done.",
  findNeedQuery: "Enter a postcode or a town.",
  findNeedChain: "Tick at least one chain.",
  findAldiNote:
    "No store needed. One entry for every store of the chain; prices can differ a little from store to store.",
  findAldiNordHidden:
    "Aldi Nord probably has no stores here, Aldi Süd serves this area. You can still add the chain with “Add store”.",
  findAldiSuedHidden:
    "This is probably the area of Aldi Nord, so Aldi Süd is not offered. You can still add the chain with “Add store”.",
  findAdd: "Add",
  findAddLabel: "Add {label}",
  findAdded: "added",
  findNone: "No store found.",
  findAmbiguous: "Please give a postcode.",
  findNeedsTown: "Please give the town too.",
  findChanged: "Page changed, update needed.",
  findBlocked: "Not available: the site refuses the request.",
  findOffline: "No connection.",
  findError: "Something went wrong.",
  findCancelled: "Cancelled.",
  findClash: "This store exists already, or the name is taken. The note may have changed; search again.",
  findSaved: "{name} added. You can fetch the prices now.",
  findAnnounce: "{name} added",
};
