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
  fetchMarketSearch:
    "{name}: the market does not answer any more. The earlier prices are kept. Search for the market again under “Where do you shop?”.",
  fetchUnavailable: "{name}: not available (prices by hand)",
  fetchThisDevice:
    "{name}: not available on this device yet (prices by hand), the cookie check has not been run on phones",
  fetchNoMarket: "{name}: no store with the chain's own market number yet (search under “Where do you shop?”)",
  fetchMarketGone: "{name}: its markets are no longer listed, skipped",
  fetchForeign: "{name}: {note} is not a Better Cooking note and stays as it is; please rename or move it.",
  fetchNational: "Lidl region unknown, national flyer",
  fetchMigrate: "{name}: please switch to prices per chain first (Stores & prices)",
  fetchCancelled: "{name}: cancelled",
  fetchNothingToAsk: "{name}: nothing to ask, every item has a price",
  fetchButton: "Fetch prices",
  fetchAgain: "Fetch again",
  fetchAgainHint: "Fetches everything again, also what is fresh.",
  fetchMore: "More actions for fetching prices",
  fetchCancel: "Cancel",
  fetchStarting: "A price fetch is starting … please wait a moment.",
  fetchSearchOn: "Stores are being searched … fetching prices works after that.",
  fetchRunning: "Fetching prices …",
  fetchStepWaiting: "waiting",
  fetchStepOffers: "offers …",
  fetchStepRegular: "regular prices …",
  fetchStepFlyer: "downloading the flyer …",
  fetchStepReading: "reading the flyer …",
  fetchStepLate: "the download takes longer than 180 s and keeps running …",
  fetchSeconds: "{n} s",
  fetchStepDone: "done",
  fetchReqOf: "{n} of {total} requests",
  fetchReqOne: "1 request",
  fetchReqMany: "{n} requests",
  fetchLeftS: "about {n} s left",
  fetchLeftMin: "about {n} min left",
  fetchChainsDone: "{done} of {all} chains done",
  fetchLargeLine:
    "Lidl offers are in the weekly flyer (a PDF of about 70 to 85 MB, depending on the region). A tap first reads how big it is; it is downloaded only after you confirm, never by itself.",
  fetchLargeButton: "Fetch the Lidl flyer",
  fetchLargeTitle: "Download the Lidl flyer?",
  fetchLargeText:
    'The flyer is a PDF of {mb} MB. Better Cooking downloads it, reads the offers and throws the file away at once; it is not stored anywhere. A flyer file that arrived is not downloaded again the same day; only a transfer that ended without the file is tried once more (up to 2 downloads a day). "Read the flyer again" loads it anew on a later day.',
  fetchLargeDataDesktop:
    "Best on Wi-Fi: on mobile data this can use a lot of data, and Cancel only stops the waiting, the transfer may finish in the background.",
  fetchLargeDataMobile:
    "On mobile data this can use a lot of data, and Cancel only stops the waiting, the transfer may finish in the background.",
  fetchLargeSent:
    "Only the addresses of the pages are sent, with the flyer id and the offer region of your store (derived from its town), no cookies and nothing else about you. Lidl hides the download button in its flyer viewer; the address of the file is public all the same.",
  fetchLargeYes: "Yes, download the flyer",
  fetchLargeAgain: "Read the flyer again",
  fetchLargeAgainHint:
    "This week's flyer was read, but no usable offers were taken from it. Reading it again downloads it anew; a body that arrived is not downloaded again the same day, a transfer that ended without it may be tried once more.",
  fetchLargeCurrent: "The flyer of this week is read already.",
  fetchLargeToday: "Lidl's flyer is done for today. A new try is possible tomorrow.",
  fetchLargeMemory: "Needs a lot of memory (about 0.5 GB). More reliable on a computer. Use Wi-Fi.",
  fetchLargeSizing: "Reading the size of the flyer …",
  fetchLargeSizeNone: "Lidl lists no flyer for today. Nothing is downloaded.",
  fetchLargeSizeUnsized: "Lidl does not state how big the flyer is, so it is not downloaded.",
  fetchLargeSizeTooLarge: "The flyer is over the size limit (100 MB), so it is not downloaded.",
  fetchLargeSizeUnreadable:
    "The data of the flyer could not be read (the page may have changed). Nothing is downloaded.",
  fetchLargeSizeError:
    "The size of the flyer could not be read (no connection, or Lidl refused). Nothing is downloaded.",
  fetchLargeSizeBusy: "Another download or a search is still running, please wait. Nothing is started on top of it.",
  fetchLargeMigrate:
    "Please switch to prices per chain first (Stores & prices). Until then nothing is asked and nothing is downloaded.",
  fetchLargeClose: "Close",
  fetchLargeSecondTry:
    "A try today ended without the file. This tap may download it once more: up to 2 downloads today, never two at once.",
  fetchLargeReadBefore:
    '{name}: this week\'s flyer was read before and gave no usable offers, so it is not downloaded again on every tap. "Read the flyer again" loads it anew.',
  fetchLargeUnusable:
    '{name}: the flyer was read, but not enough offers could be taken from it (a flyer of another kind, or a layout that changed), so nothing was changed. "Read the flyer again" loads it anew.',
  fetchLargeSecond:
    "{name}: the flyer of another region was read in this run; the flyer for this store follows with the next tap.",
  fetchLargeBusy:
    "{name}: the first download is still running, please wait. Nothing is started on top of it; when it has ended, a new tap is allowed.",
  fetchLargeFlyerChanged:
    "{name}: Another flyer is listed now than the one the question named, so nothing was downloaded. Tap the flyer button again to see its size.",
  fetchLargeNoFlyer: "{name}: Lidl lists no flyer for today, so nothing was changed. Try again later.",
  fetchLargeSpentBody:
    "{name}: the flyer file arrived today already (also one that came after the run had stopped waiting, its offers were not taken over), so it is not downloaded again today. A new tap is possible tomorrow.",
  fetchLargeSpentRefused:
    "{name}: Lidl's server refused the download. It is not asked again today; a new tap is possible tomorrow.",
  fetchLargeSpentTooLarge:
    "{name}: the flyer file is over the size limit. It is not asked again today; a new tap is possible tomorrow.",
  fetchLargeSpentTwice:
    "{name}: the connection was lost twice while the flyer downloaded. It is not asked again today; a new tap is possible tomorrow.",
  fetchSummaryTitle: "Last fetch",
  fetchNone: "No prices fetched yet. One tap fetches offers and regular prices for your stores.",
  fetchStale: "Offers of {from}–{until} · new week since {day}",
  fetchStaleNoWeek: "Offers are out of date",
  fetchNoFetchable:
    "The chains in use still need a store with the chain's own market number (search under “Where do you shop?”), or Better Cooking does not know the chain. Their prices come by hand.",
  fetchUnlistedFor:
    "{stores}: the markets are not in the chain's list any more (looked at again after 7 days, or with “Fetch again”). Search for stores near you under “Where do you shop?” and take one of the chain.",
  fetchIdleFor:
    "{stores}: no place to measure from is set, so no prices are fetched and nothing is planned for it. Enter your place.",
  fetchIdlePlace: "Enter your place",
  fetchIdleRows:
    "{stores}: the row is on “auto” but has no coordinates, so the distance cannot be measured and nothing is fetched or planned for it. Search for it again under “Where do you shop?” and take it.",
  fetchPausedFor: "Not fetched automatically for now (until the day in brackets): {stores}",
  fetchMissingFor: "No prices yet for {stores}",
  fetchDamagedFor: "The prices for {stores} are damaged, “Fetch prices” rewrites them.",
  fetchNoChain:
    "Better Cooking fetches prices per chain. Enter your place under “Where do you shop?” and search for stores near you, so Better Cooking knows which chains come into question.",
  fetchConfirmTitle: "Fetch prices from the web?",
  fetchConfirmIntro:
    'Better Cooking reads the public offer pages of your stores and writes the prices into your vault (folder "Prices"). This happens when you tap "Fetch prices", and, if you tick the box below, also when you open the shopping plan.',
  fetchConfirmHosts: "Pages asked",
  fetchConfirmSent:
    "Only the address of the page is sent: for Penny the region and week, for Kaufland the market number, for Globus the market and the name of an ingredient, for Fristo the market page, for EDEKA the offer page of your market, for REWE the number of your market and the name of an ingredient per request, and for the regular prices of Aldi Nord and Aldi Süd (only of a chain you use) the addresses of product pages, from which the ingredients of your shopping list can be told (never your place). No cookies, no accounts.",
  fetchConfirmReference:
    "For ingredients no chain in your plan has, Better Cooking also reads the regular prices of Aldi Nord (www.aldi-nord.de), even when no Aldi Nord store is near you. Only the addresses of product pages are sent, so the ingredients on your shopping list can be told from them, and your IP address; your place is not sent. Without the tick below, no request goes there.",
  fetchConfirmReferenceBack:
    'For ingredients no chain in your plan has, Better Cooking also reads the regular prices of Aldi Nord (www.aldi-nord.de), even when no Aldi Nord store is near you. Only the addresses of product pages are sent, so the ingredients on your shopping list can be told from them, and your IP address; your place is not sent. "Allow reference prices" only saves your answer on this device; no fetch starts. Until then, no request goes there.',
  fetchReferenceBox: "Ask Aldi Nord (www.aldi-nord.de) for reference prices",
  fetchReferenceTitle: "Reference prices from Aldi Nord?",
  fetchReferenceNo: "No reference prices",
  fetchReferenceAgain: "Allow reference prices from Aldi Nord",
  fetchReferenceAllow: "Allow reference prices",
  fetchReferenceCancel: "Cancel",
  fetchConfirmSize:
    "Data (pages read, without compression): offers about 1-4 MB per chain and week, regular prices about 0.2-2 MB per chain, and about 12 MB per chain when many list items need one; with several chains, add them up. For Penny the store list (about 4 MB) is read when Penny's offers are due and the region of its market is not known for this week (once per run; afterwards the region counts for the week). Aldi Süd: its sitemap (about 0.84 MB, once a day and start of Obsidian) and each product page (about 0.85 MB, usually one per list item, at most two per candidate list, so up to four to six for an item that nothing fits) count, so a run for many list items reaches the budget of 12 MB (automatically 4 MB a day: the sitemap and about 3 pages) after about 13 pages and continues on the next try. On mobile data this counts.",
  fetchAutoBox: "Fetch prices automatically when I open the shopping plan and they are older than 1 day",
  fetchAutoWhat:
    'Fetched then: this week\'s offers when the offer week changed since the last fetch (per chain), and regular prices for list items whose regular price is older than 30 days or missing. "Older than 1 day" is the limit of tries, not of freshness: a chain is asked at most once a day, and only when something is due. Never at start-up, never on a timer, never in the background, and not while the device is offline. After a refusal or a changed page, a chain is not asked automatically for 7 days.',
  fetchAutoSize:
    "Data: offers about 1-4 MB per chain and week; regular prices about 0.2-2 MB per chain and day in the usual case (Aldi Süd: 3-4 MB, its pages are large), at most about 4 MB per chain and day; in the worst case about 120 MB a month for a chain such as Aldi Nord or Globus. For Penny, add the store list (about 4 MB) when offers are due and the region of the chain's market is not known for this week (at most once a day). On mobile data this counts. You can turn the box off here at any time, it is kept on this device only.",
  fetchAutoSwitch: "Fetch prices automatically when I open the shopping plan (this device)",
  fetchAutoSwitchHint: "At most once a day per chain, only when something is due.",
  setFetchAuto: "Fetch prices when I open the shopping plan",
  briefFetchAuto: "Fetch prices by itself when you open the plan and they are older than a day. This device only.",
  setFetchAutoDesc:
    'Once a chain is due, at most one try a day per chain, never at start-up or in the background, and not while offline. It works only after you confirmed the notice of "Fetch prices". Until you chose, the notice asks with its box ticked; an Off you chose stays Off. Kept on this device only, not synchronised.',
  fetchAutoOn: "On",
  fetchAutoOff: "Off",
  fetchConfirmYes: "Got it, fetch prices",
  fetchConfirmNo: "Not now",
};
