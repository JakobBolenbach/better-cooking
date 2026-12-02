// English strings of the summary of a price fetch (#238, ADR 0012); added to src/strings/en.ts by src/i18n.ts.
import type { fetchDe } from "./fetchDe";

export const fetchEn: Record<keyof typeof fetchDe, string> = {
  fetchOfferN: "{n} offers",
  fetchOffer1: "1 offer",
  fetchRegularN: "{n} regular prices",
  fetchRegular1: "1 regular price",
  fetchNothingNew: "nothing new",
  fetchOk: "{name}: {parts} ✓",
  fetchPartial: "{name}: {parts}, but not everything was read",
  fetchBlocked: "{name} refused the request (the site blocks automated requests). The earlier prices are kept.",
  fetchBlockedKept: "{name} refused the request (the site blocks automated requests). Prices of {day} are kept.",
  fetchChanged: "The page of {name} changed; Better Cooking needs an update.",
  fetchOffline: "{name}: no connection. The earlier prices are kept.",
  fetchError: "{name}: something went wrong. The earlier prices are kept.",
  fetchUnavailable: "{name}: not available (prices by hand)",
  fetchNoMarket: "{name}: no market chosen yet",
  fetchNoPostcode:
    "{name}: the market line of the Stores note has no postcode, so its region cannot be checked. Add postcode and town at the end of the line (like “50667 Köln”), or remove the store (that also deletes the prices you wrote for it and its product choices) and add it again with “Find stores”",
  fetchMarketGone:
    "{name}: market not found in the chain's list any more. Remove the store on the Stores page and add a market with “Find stores”. Removing also deletes the prices you wrote for it and its product choices",
  fetchForeign: "{name}: The note in the prices folder was not written by Better Cooking and stays as it is.",
  fetchCancelled: "{name}: cancelled",
  fetchButton: "Fetch prices",
  fetchAgain: "Fetch again",
  fetchAgainHint: "Fetches everything again, also what is fresh.",
  fetchMore: "More actions for fetching prices",
  fetchCancel: "Cancel",
  fetchRunning: "Fetching prices …",
  fetchStepWaiting: "waiting",
  fetchStepOffers: "offers …",
  fetchStepRegular: "regular prices …",
  fetchStepDone: "done",
  fetchSummaryTitle: "Last fetch",
  fetchNone: "No prices fetched yet. One tap fetches offers and regular prices for your stores.",
  fetchStale: "Offers of {from}–{until} · new week since {day}",
  fetchStaleNoWeek: "Offers are out of date",
  fetchNoFetchable:
    "The stores with a chain still need a market (“Find stores”), or Better Cooking does not know the chain. Their prices come by hand.",
  fetchUnlistedFor:
    "{stores}: market not in the chain's list any more. Remove the store on the Stores page and add a market with “Find stores”. Removing also deletes the prices you wrote for it and its product choices",
  fetchNoPostcodeFor:
    "{stores}: the market line has no postcode. Add postcode and town at the end of the line (like “50667 Köln”), or remove the store (that also deletes the prices you wrote for it and its product choices) and add it again with “Find stores”",
  fetchPausedFor: "Not fetched automatically for now (until the day in brackets): {stores}",
  fetchMissingFor: "No prices yet for {stores}",
  fetchDamagedFor: "The prices for {stores} are damaged, “Fetch prices” rewrites them.",
  fetchNoChain: "Tap “Find stores” on Stores & prices and Better Cooking can fetch the prices.",
  fetchConfirmTitle: "Fetch prices from the web?",
  fetchConfirmIntro:
    'Better Cooking reads the public offer pages of your stores and writes the prices into your vault (folder "Prices"). This happens when you tap "Fetch prices", and, if you tick the box below, also when you open the shopping plan.',
  fetchConfirmHosts: "Pages asked",
  fetchConfirmSent:
    "Only the address of the page is sent: for Penny the region and week, for Kaufland the market number, for Globus the market and the name of an ingredient, for Aldi Nord none of these. No cookies, no accounts.",
  fetchConfirmSize:
    "Data (pages read, without compression): offers about 1-4 MB per store and week, regular prices about 0.2-2 MB per store, and about 12 MB per store when many list items need one; with several stores, add them up. For Penny the store list (about 4 MB) is read when offers of a Penny store are due and its region is not known for this week (once per run; afterwards the region counts for the week). On mobile data this counts.",
  fetchAutoBox: "Fetch prices automatically when I open the shopping plan and they are older than 1 day",
  fetchAutoWhat:
    "Fetched then: this week's offers when the offer week changed since the last fetch (per chain), and regular prices for list items whose regular price is older than 30 days or missing. \"Older than 1 day\" is the limit of tries, not of freshness: a store is asked at most once a day, and only when something is due. Never at start-up, never on a timer, never in the background, and not while the device is offline. After a refusal, a changed page or a market that is gone from the chain's list, a store is not asked automatically for 7 days.",
  fetchAutoSize:
    "Data: offers about 1-4 MB per store and week; regular prices about 0.2-2 MB per store and day in the usual case, at most about 4 MB per store and day; in the worst case about 120 MB a month for a store such as Aldi Nord or Globus. For Penny, add the store list (about 4 MB) when offers are due and the region of a store is not known for this week (at most once a day per store). On mobile data this counts. You can turn the box off here at any time, it is kept on this device only.",
  fetchAutoSwitch: "Fetch prices automatically when I open the shopping plan (this device)",
  fetchAutoSwitchHint: "At most once a day per store, only when something is due.",
  setFetchAuto: "Fetch prices when I open the shopping plan",
  briefFetchAuto: "Fetch prices by itself when you open the plan and they are older than a day. This device only.",
  setFetchAutoDesc:
    'Once a store is due, at most one try a day per store, never at start-up or in the background, and not while offline. It works only after you confirmed the notice of "Fetch prices". Off also means you have not chosen yet: the notice then asks, with its box ticked. Kept on this device only, not synchronised.',
  fetchAutoOn: "On",
  fetchAutoOff: "Off",
  fetchConfirmYes: "Got it, fetch prices",
  fetchConfirmNo: "Not now",
};
