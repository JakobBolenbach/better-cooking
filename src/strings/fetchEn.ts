// English strings of the summary of a price fetch (#238, ADR 0012); added to src/strings/en.ts by src/i18n.ts.
import type { fetchDe } from "./fetchDe";

export const fetchEn: Record<keyof typeof fetchDe, string> = {
  fetchOfferN: "{n} offers",
  fetchOffer1: "1 offer",
  fetchRegularN: "{n} regular prices",
  fetchRegular1: "1 regular price",
  fetchNothingNew: "nothing new",
  fetchDropped: "{n} rows not taken over",
  fetchOk: "{name}: {parts} ✓",
  fetchPartial: "{name}: {parts}, but not everything was read",
  fetchBlocked: "{name} refused the request (the site blocks automated requests). The earlier prices are kept.",
  fetchBlockedKept: "{name} refused the request (the site blocks automated requests). Prices of {day} are kept.",
  fetchChanged: "The page of {name} changed; Better Cooking needs an update.",
  fetchOffline: "{name}: no connection. The earlier prices are kept.",
  fetchError: "{name}: something went wrong. The earlier prices are kept.",
  fetchUnavailable: "{name}: not available (prices by hand)",
  fetchNoMarket: "{name}: no market chosen yet",
  fetchMarketGone: "{name}: market not found in the chain's list any more, please search for it again",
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
  fetchStepFlyer: "downloading the flyer …",
  fetchStepReading: "reading the flyer …",
  fetchSeconds: "{n} s",
  fetchStepDone: "done",
  fetchLargeLine:
    "Lidl offers are in the weekly flyer (a PDF of about {mb} MB). It is fetched only when you tap, never by itself.",
  fetchLargeButton: "Fetch the Lidl flyer (about {mb} MB)",
  fetchLargeTitle: "Download the Lidl flyer?",
  fetchLargeText:
    'The flyer is a PDF of about {mb} MB. Better Cooking downloads it, reads the offers and throws the file away at once; it is not stored anywhere. It is downloaded only once per week and region, unless you tap "Read the flyer again". Best on Wi-Fi: on mobile data this can use a lot of data, and Cancel only stops the waiting, the transfer may finish in the background.',
  fetchLargeSent:
    "Only the addresses of the pages are sent, with the flyer id and the offer region of your store (derived from its town), no cookies and nothing else about you. Lidl hides the download button in its flyer viewer; the address of the file is public all the same.",
  fetchLargeYes: "Yes, download the flyer",
  fetchLargeAgain: "Read the flyer again (about {mb} MB)",
  fetchLargeAgainHint: "The flyer of this week was read already. Reading it again downloads it anew.",
  fetchLargeMobile:
    "On a phone a file of this size needs a lot of memory, and Obsidian may close while it is read. Use Wi-Fi and close other apps first.",
  fetchLargeReadBefore:
    '{name}: this week\'s flyer was read before and gave no usable offers, so it is not downloaded again on every tap. "Read the flyer again" loads it anew.',
  fetchLargeUnusable:
    '{name}: the flyer was read, but not enough offers could be taken from it (a flyer of another kind, or a layout that changed), so nothing was changed. "Read the flyer again" loads it anew.',
  fetchLargeSecond:
    "{name}: the flyer of another region was read in this run; the flyer for this store follows with the next tap.",
  fetchLargeBusy:
    "{name}: the earlier download is still running in the background. Wait until it has finished, then tap again.",
  fetchSummaryTitle: "Last fetch",
  fetchNone: "No prices fetched yet. One tap fetches offers and regular prices for your stores.",
  fetchStale: "Offers of {from}–{until} · new week since {day}",
  fetchStaleNoWeek: "Offers are out of date",
  fetchNoFetchable:
    "The stores with a chain still need a market (“Find stores”), or Better Cooking does not know the chain. Their prices come by hand.",
  fetchMissingFor: "No prices yet for {stores}",
  fetchDamagedFor: "The prices for {stores} are damaged, “Fetch prices” rewrites them.",
  fetchNoChain: "Tap “Find stores” on Stores & prices and Better Cooking can fetch the prices.",
  fetchConfirmTitle: "Fetch prices from the web?",
  fetchConfirmIntro:
    'Better Cooking reads the public offer pages of your stores and writes the prices into your vault (folder "Prices"). This only happens when you tap "Fetch prices".',
  fetchConfirmHosts: "Pages asked",
  fetchConfirmSent:
    "Only the address of the page is sent: for Penny the region and week, for Kaufland the market number, for Globus the market and the name of an ingredient, for Aldi Nord none of these. No cookies, no accounts.",
  fetchConfirmSize:
    "Data (pages read, without compression): offers about 1-4 MB per store and week, regular prices about 0.2-2 MB per store, and about 12 MB per store when many list items need one; with several stores, add them up. For Penny the store list (about 4 MB) is read when the Penny store is fetched and its region is not yet confirmed for this week, so at most once a week per Penny store. On mobile data this counts.",
  fetchConfirmYes: "Got it, fetch prices",
  fetchConfirmNo: "Not now",
};
