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
  fetchPartial: "{name}: {parts}, incomplete ({why})",
  fetchGapLimit: "limit of one fetch reached",
  fetchGapCancelled: "cancelled",
  fetchGapConnection: "connection lost",
  fetchGapUnreadable: "some pages could not be read",
  fetchGapMissing: "some details are missing",
  fetchGapOldFlyer: "the new flyer is not out yet",
  fetchGapOther: "not everything was read",
  fetchBlocked: "{name} refused the request (the site blocks automated requests). {tail}",
  fetchBlockedKept: "{name} refused the request (the site blocks automated requests). Prices of {day} are kept.",
  fetchChanged: "{name}: the page looked different than expected. {tail}",
  fetchOffline: "{name}: no answer",
  fetchTimeout: "{name}: did not answer in time",
  fetchServer: "{name}: the site has a problem right now",
  fetchUnexpected: "{name}: the site returned something other than expected",
  fetchAllOffline: "None of the chains that were asked answered.",
  fetchActionCheck: "Check the internet connection, then tap “{button}” again.",
  fetchActionLater: "Tap “{button}” again later.",
  fetchDoneFor: "Fetched: {names} ✓",
  fetchTailKeptFor: "The earlier prices of {names} are kept.",
  fetchTailUsualFor: "For {names} the plan works with regular prices until new offers are in.",
  fetchNothingDue: "{name}: nothing due",
  fetchError: "{name}: something went wrong",
  fetchTailKept: "The earlier prices are kept.",
  fetchTailExpired: "The offers have ended; the plan works with regular prices until new ones are in.",
  fetchMarketSearch:
    "{name}: the market does not answer any more. {tail} Search for the market again under “Where do you shop?”.",
  fetchUnavailable: "{name}: not available (prices by hand)",
  fetchNoMarket: "{name}: no store with the chain's own market number yet (search under “Where do you shop?”)",
  fetchMarketGone: "{name}: its markets are no longer listed, skipped",
  fetchForeign: "{name}: {note} is not a Better Cooking note and stays as it is; please rename or move it.",
  fetchNational: "Lidl region unknown, national flyer",
  fetchMigrate: "{name}: please switch to prices per chain first (Stores & prices)",
  fetchCancelled: "{name}: cancelled",
  fetchNothingToAsk: "{name}: nothing to ask, every item has a price",
  fetchButton: "Fetch prices",
  fetchAgain: "Fetch again",
  fetchAgainHint:
    "Fetches everything again, also what is fresh. A Lidl flyer that was read already (about 70 to 85 MB) is not downloaded again.",
  fetchMore: "More actions for fetching prices",
  fetchCancel: "Cancel",
  fetchStarting: "A price fetch is starting … please wait a moment.",
  fetchSearchOn: "Stores are being searched … fetching prices works after that.",
  fetchRunning: "Fetching prices …",
  fetchStepWaiting: "waiting",
  fetchStepOffers: "offers …",
  fetchStepRegular: "regular prices …",
  fetchStepHeld: "the flyer follows after the other chains",
  fetchStepFlyer: "downloading the flyer …",
  fetchStepFlyerSize: "Lidl flyer ({mb} MB) …",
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
  fetchLargeReadBefore:
    "{name}: this week's flyer was read before and gave no usable offers, so it (about 70 to 85 MB) is not downloaded again on every fetch. Only an update of Better Cooking that changes the reading tries it again.",
  fetchLargeUnusable:
    "{name}: the flyer was read, but not enough offers could be taken from it (a flyer of another kind, or a layout that changed), so nothing was changed. Only an update of Better Cooking that changes the reading tries it again.",
  fetchLargeSecond:
    "{name}: the flyer of another region was read in this run; the flyer for this store follows with the next fetch.",
  fetchLargeBusy:
    "{name}: the first download is still running, please wait. Nothing is started on top of it; when it has ended, a new fetch is allowed.",
  fetchLargeNoFlyer: "{name}: Lidl lists no flyer for today, so nothing was changed. Try again later.",
  fetchLargeSpentBody:
    "{name}: the flyer file arrived today already (also one that came after the run had stopped waiting, its offers were not taken over), so it is not downloaded again today. A new try is possible tomorrow.",
  fetchLargeSpentRefused:
    "{name}: Lidl's server refused the download. It is not asked again today; a new try is possible tomorrow.",
  fetchLargeSpentTooLarge:
    "{name}: the flyer file is over the size limit. It is not asked again today; a new try is possible tomorrow.",
  fetchLargeSpentTwice:
    "{name}: the connection was lost twice while the flyer downloaded. It is not asked again today; a new try is possible tomorrow.",
  fetchLargeSpentHeld:
    "{name}: the last download of the flyer was not finished (cancelled, too slow, Obsidian closed, or the flyer could not be read). The automatic fetch leaves Lidl out until the end of the flyer's week; a tap on “Fetch prices” downloads it.",
  fetchSummaryTitle: "Last fetch",
  fetchNone: "No prices fetched yet. One tap fetches offers and regular prices for your stores.",
  fetchLastWeek: "{stores}: offers of last week",
  fetchExpiredFor: "Offers ended: {stores}",
  fetchUntil: "{name} (until {day})",
  fetchNoOffersFor: "{stores}: no offers yet",
  fetchPendingFor: "{stores}: offers only from {day}",
  fetchEarlyFor: "{stores}: so far only the preview of this week",
  fetchNoFetchable:
    "The chains in use still need a store with the chain's own market number (search under “Where do you shop?”), or Better Cooking does not know the chain. Their prices come by hand.",
  fetchUnlistedFor:
    "{stores}: the markets are not in the chain's list any more (looked at again after 7 days, or with “Fetch again”). Search for stores near you under “Where do you shop?” and take one of the chain.",
  fetchIdleFor:
    "{stores}: no place to measure from is set, so no prices are fetched and nothing is planned for it. Enter your place.",
  fetchIdlePlace: "Enter your place",
  fetchIdleRows:
    "{stores}: the row is on “auto” but has no coordinates, so the distance cannot be measured and nothing is fetched or planned for it. Search for it again under “Where do you shop?” and take it.",
  fetchPausedChanged: "{name}: the page looked different than expected.",
  fetchPausedBlocked: "{name}: the site refused the request.",
  fetchPausedNothing: "You do not need to do anything.",
  fetchPausedOffers: "The plan goes on with the offers that are still valid there.",
  fetchPausedRegular: "For now the plan uses only regular prices there.",
  fetchPausedNone: "For now the plan has no fetched prices from there.",
  fetchPausedUntil: "The next automatic try is on {day} at the earliest, when you open the shopping plan.",
  fetchPausedOff: "The automatic fetch is off.",
  fetchPausedTry: "To try again: “{button}” (menu ⋯).",
  fetchPausedNotAuto: "This device does not fetch it automatically.",
  fetchOverFor: "{stores}: the offers ran until {day}, new ones come from {next}.",
  fetchPausedRetry: "If you do not want to wait: “{button}” (menu ⋯).",
  fetchMissingFor: "No prices yet for {stores}",
  fetchDamagedFor: "The prices for {stores} are damaged, “Fetch prices” rewrites them.",
  fetchNoChain:
    "Better Cooking fetches prices per chain. Enter your place under “Where do you shop?” and search for stores near you, so Better Cooking knows which chains come into question.",
  fetchConfirmTitle: "Fetch prices from the web?",
  fetchConfirmIntro:
    'Better Cooking reads the public offer pages of your stores and writes the prices into your vault (folder "Prices"). This happens when you tap "Fetch prices", and, if you tick the box below, also when you open the shopping plan.',
  fetchConfirmHosts: "Pages asked",
  fetchConfirmSent:
    "Only the address of the page is sent: for Penny the region and week, for Kaufland the market number, for Globus the market and the name of an ingredient, for Fristo the market page, for EDEKA the offer page of your market, for REWE the number of your market and the name of an item per request, and for the regular prices of Aldi Nord and Aldi Süd (only of a chain you use) the addresses of product pages, from which the ingredients of your shopping list can be told (never your place). No cookies, no accounts.",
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
  fetchConfirmLidl:
    "Lidl: The offers are in the weekly flyer (a PDF of about 70 to 85 MB a week, depending on the region). It is downloaded only when a new flyer is out; Better Cooking reads the offers and throws the file away at once, it is not stored anywhere. Only the addresses of the pages are sent, with the flyer id and the offer region of your store (derived from its town), no cookies and nothing else about you. Lidl hides the download button in its flyer viewer; the address of the file is public all the same. Cancel only stops the waiting, the transfer may finish in the background. On mobile data this counts.",
  fetchConfirmLidlDesktop:
    "On a computer it is also downloaded by the automatic fetch while the box below is ticked; Wi-Fi is best.",
  fetchConfirmLidlMobile:
    "On a phone or tablet Lidl is never fetched automatically, only when you tap “Fetch prices” or “Fetch again”; Wi-Fi is best. Needs a lot of memory (about 0.5 GB), more reliable on a computer.",
  fetchAutoBox: "Fetch prices automatically when I open the shopping plan and they are older than 1 day",
  fetchAutoWhat:
    'Fetched then: this week\'s offers when the offer week changed since the last fetch (per chain), and regular prices for list items whose regular price is older than 30 days or missing. "Older than 1 day" is the limit of tries, not of freshness: a chain is asked at most once a day, and only when something is due. Never at start-up, never on a timer, never in the background, and not while the device is offline. After a refusal or a changed page, a chain is not asked automatically for 7 days (after a changed page only until an update of Better Cooking reads that chain anew, if that comes sooner).',
  fetchAutoSize:
    "Data: offers about 1-4 MB per chain and week; regular prices about 0.2-2 MB per chain and day in the usual case (Aldi Süd: 3-4 MB, its pages are large), at most about 4 MB per chain and day; in the worst case about 120 MB a month for a chain such as Aldi Nord or Globus. For Penny, add the store list (about 4 MB) when offers are due and the region of the chain's market is not known for this week (at most once a day). On mobile data this counts. You can turn the box off here at any time, it is kept on this device only.",
  fetchAutoSwitch: "Fetch prices automatically when I open the shopping plan (this device)",
  fetchAutoSwitchHint: "At most once a day per chain, only when something is due.",
  setFetchAuto: "Fetch prices when I open the shopping plan",
  briefFetchAuto: "Fetch prices by itself when you open the plan and they are older than a day. This device only.",
  setFetchAutoDesc:
    'Once a chain is due (for Lidl a new weekly flyer, about 70 to 85 MB; on a phone or tablet only by a tap), at most one try a day per chain, never at start-up or in the background, and not while offline. It works only after you confirmed the notice of "Fetch prices". Until you chose, the notice asks with its box ticked; an Off you chose stays Off. Kept on this device only, not synchronised.',
  fetchAutoOn: "On",
  fetchAutoOff: "Off",
  fetchConfirmYes: "Got it, fetch prices",
  fetchConfirmNo: "Not now",
};
