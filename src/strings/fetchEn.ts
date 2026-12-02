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
    "The stores with a chain still need a market, or Better Cooking does not know the chain. Their prices come by hand.",
  fetchMissingFor: "No prices yet for {stores}",
  fetchNoChain: "Give a store a chain on Stores & prices and Better Cooking can fetch its prices.",
  fetchConfirmTitle: "Fetch prices from the web?",
  fetchConfirmIntro:
    'Better Cooking reads the public offer pages of your stores and writes the prices into your vault (folder "Prices"). This only happens when you tap "Fetch prices".',
  fetchConfirmHosts: "Pages asked",
  fetchConfirmSent:
    "Only the address of the page is sent: for Penny the region and week, for Kaufland the market number, for Globus the market and the name of an ingredient, for Aldi Nord none of these. No cookies, no accounts.",
  fetchConfirmSize:
    "Data (pages read, without compression): offers about 1-4 MB per store and week, regular prices about 0.2-2 MB per store, at most about 12 MB per tap. On mobile data this counts.",
  fetchConfirmYes: "Got it, fetch prices",
  fetchConfirmNo: "Not now",
};
