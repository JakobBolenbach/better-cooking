// English strings of "Where do you shop?" and the minimum-input hint (#330, ADR 0012 D2 to D7); added to src/strings/en.ts by src/i18n.ts.
import type { nearDe } from "./nearDe";

export const nearEn: Record<keyof typeof nearDe, string> = {
  nearOther: "Other store (prices by hand)",
  nearTitle: "Where do you shop?",
  nearIntro:
    "Enter a postcode or town and a radius. Better Cooking then looks for the stores nearby and takes them as stops for your shopping trip. Prices are per chain.",
  nearPlaceLabel: "Postcode or town",
  nearPlaceHint:
    "For example 50667 Köln. “Look up place” sends your text and your IP address to Photon (komoot, OpenStreetMap data). Only the place, accurate to about 1 km, is saved, never a street.",
  nearLookup: "Look up place",
  nearLookingUp: "Looking up the place …",
  nearPick: "Pick your place:",
  nearPlaceNone: "I do not know that place. Check the spelling or enter the postcode.",
  nearPlaceFailed: "The place lookup (Photon) cannot be reached right now: {why}.",
  nearPlaceOffline:
    "Offline: an approximation from stores read in this session (the middle of the postcode, not the town itself). Check that it fits.",
  nearPlaceBusy: "Another request is running. You can look up the place afterwards.",
  nearPlaceNeedText: "Enter a postcode or a town.",
  nearPlaceSet: "Your place: {text}",
  nearPlaceNotSet: "No place picked yet.",
  nearPlaceSaveFailed: "The place could not be written to the Stores note.",
  nearPlaceInvalid:
    "Place, position or radius in the Stores note cannot be read and are not used. Pick them again here and they will be overwritten.",
  nearRadius: "Radius",
  nearRadiusChip: "{km} km",
  nearRadiusNote: "Straight line. The drive time assumes 1.3 times the distance.",
  nearOwnZipMissing:
    "REWE is ticked, but your place has no postcode. Enter the postcode in the place line and tap “Look up place”.",
  nearNoteSentRewe: "The search sends your postcode and your IP address to www.rewe.de, one request per search.",
  nearNoteFetchRewe:
    "Markets found are used by the price fetch, the automatic one too: it sends the market number and the name of every item of your list to www.rewe.de.",
  nearNoteRiskRewe: "REWE has not agreed. You ask at your own risk.",
  nearNoteSentEdeka:
    "The search sends your postcode (else your town) and your IP address to www.edeka.de, one request per search.",
  nearNoteFetchEdeka:
    "Markets found are used by the price fetch, the automatic one too: it reads the offer page of the market from www.edeka.de.",
  nearNoteRiskEdeka: "EDEKA's terms of use forbid automated reading and storing. You do it at your own risk.",
  nearNoteSentBoth:
    "The search sends your postcode (for EDEKA else your town) and your IP address to www.rewe.de and www.edeka.de, one request per chain and search.",
  nearNoteFetchBoth:
    "Markets found are used by the price fetch, the automatic one too: for REWE it sends the market number and the name of every item of your list to www.rewe.de, for EDEKA it reads the offer page of the market from www.edeka.de.",
  nearNoteRiskBoth:
    "REWE has not agreed, and EDEKA's terms of use forbid automated reading and storing. You do it at your own risk.",
  nearChains: "Chains to search",
  nearNotSearched: "Cannot be searched",
  nearWhyTerms: "The terms of use forbid automatic reading.",
  nearWhyBot: "The site's bot protection does not allow it; we do not get around that.",
  nearWhyNoPrices: "The prices are not in the plain page text.",
  nearSearch: "Search stores nearby",
  nearCancel: "Cancel",
  nearNeedPlace: "Pick your place first.",
  nearNeedChain: "Tick at least one chain.",
  nearAsking: "Searching {chain} …",
  nearFetching: "Prices are being fetched. You can search afterwards.",
  nearSearchOn: "Stores are being searched … you can search after that.",
  nearNoticeTitle: "Before the first search",
  nearNoticeIntro:
    "The search loads the store lists of the ticked chains. For Kaufland, Lidl and Globus it also reads the lists of Penny, Aldi Nord and Fristo as a town index, even if you did not tick those. Your device works out which stores lie within your radius. It starts only when you tap “Search stores nearby”.",
  nearNoticeHosts: "These servers are asked:",
  nearNoticeSent:
    "Your coordinates are not sent to any chain, but the requests that follow depend on them: Kaufland can see which files of towns near you are read, Lidl the names of up to three towns. Photon gets the addresses of the Globus stores in the radius, Overpass (for Aldi Süd) your place to 2 decimals and the radius, both with your IP address.",
  nearNoticeSize:
    "Up to about 10 MB are read (Penny about 4 MB, Aldi Nord about 1.8 MB, Fristo about 140 KB), with at least one second between requests to a server. Stores found are written to your Stores note afterwards; the lists themselves are not stored.",
  nearNoticeYes: "Got it, search stores",
  nearNoticeNo: "Not now",
  nearResultTitle: "Result of the search",
  nearFound: "{n} found",
  nearFoundCut: "{n} in the radius, the nearest {kept} saved",
  nearNone: "No store within the radius.",
  nearNoneIncomplete: "None found, but the search was not complete.",
  nearNordSued: "No Aldi Nord store here, Aldi Süd is the one here.",
  nearNordNone: "No Aldi Nord store within the radius.",
  nearFailed: "Not searched.",
  nearFailBlocked: "The site refuses the request.",
  nearFailChanged: "The site has changed, an update is needed.",
  nearFailOffline: "No connection.",
  nearFailServer: "The service is down or overloaded.",
  nearFailServerOsm: 'OpenStreetMap is often busy. Try again later, or enter the chain with "Add chain anyway".',
  nearFailTimeout: "Timed out.",
  nearFailLimit: "The request limit of the search is reached.",
  nearFailCancelled: "Cancelled.",
  nearFailNoPostcode: "Your place has no postcode. Enter it in the place line, tap “Look up place” and search again.",
  nearFailError: "Something went wrong.",
  nearHintTownsOnly: "Only towns with a known position were searched, stores may be missing.",
  nearHintCapped: "Not all towns were read (cap), the nearest first.",
  nearHintReach: "The radius is larger than the area the town data covers (about 22 km around a town).",
  nearHintCut: "The search ended early, stores may be missing.",
  nearHintIndexGaps: "A list of towns was missing, towns may be missing.",
  nearHintBestEffort: "Best effort from OpenStreetMap, stores may be missing.",
  nearHintPostcodeOnly:
    "Only the markets the chain names for your postcode were read, markets inside the radius may be missing.",
  nearHintPinsMissing: "{n} stores without a position, they are missing from the list.",
  nearMerge: "New: {added}, removed: {removed}, kept: {kept}.",
  nearMergeFilled: "{n} rows got a position or address.",
  nearMergeOutside:
    "{n} stores lie outside the radius and stay in the note because you set them so. The list shows them with the reason.",
  nearMergeFailed: "Unchanged because the search failed: {chains}.",
  nearStatusBusy: "Another request is running. You can search afterwards.",
  nearStatusCancelled: "Cancelled, nothing was changed in the Stores note.",
  nearStatusInvalid: "The place is outside Germany or the radius is not allowed.",
  nearStatusWriteFailed: "The Stores note could not be written.",
  nearAddAnyway: "Add chain anyway",
  nearAddAnywayLabel: "Add {chain} anyway",
  nearAddedAnyway: "✓ added, not on the route",
  nearAddClash: "This chain is in the list already, nothing was written.",
  nearAddedDone: "{chain} added, not on the route.",
  nearEditChanged:
    "The note changed in the meantime, so nothing was written. The list shows the current note now; please tap again.",
  nearEditFailed: "The note could not be written. Check whether it is read-only and try again.",
  nearStopsTitle: "Stores for your route",
  nearStopsEmpty: "No stores yet. Search nearby above or add a chain.",
  nearStopsInvalid: "{n} rows of the stores table cannot be read and are not used. You find them in the note.",
  nearNoneShown: "No stores within the radius. Search above with “{search}”.",
  nearStopKm: "{km} km straight line",
  nearLidlRegion:
    "The region of the Lidl store is unknown, so the national flyer is used. If the store is in your radius, run “{search}” again with Lidl ticked: the flyer of this store’s region is read from then on.",
  nearNotOnRoute: "not on the route",
  nearReasonWholeChain: "Applies to the whole chain. The trip there is not counted.",
  nearReasonNoIdMarket: "Without a market number the fetch gets no prices. “{search}” adds stores with a number.",
  nearReasonNoIdAuto: "Counts only once you set the row to “yes”.",
  nearReasonNeedPlace: "Set your place first. Then “{search}” can get it if the chain is ticked.",
  nearReasonNeedPlaceInside:
    "Set your place first. Then “{search}” can only get it if the chain is ticked and the store is inside your radius.",
  nearReasonNoPosition: "No position. Enter the store again or remove the row in the note.",
  nearReasonOsmChain:
    "No position. The search does not fill this row; the Aldi Süd stores it finds are added as rows of their own.",
  nearReasonNotFound: "Not found in the last search. Check the id or remove the row if the store is closed.",
  nearReasonSearchFills: "No position. “{search}” gets it if the chain is ticked.",
  nearReasonSearchFillsInside:
    "No position. “{search}” can only get it if the chain is ticked and the store is inside your radius.",
  nearOutside: "outside the radius",
  nearOutsideSet: "outside the radius · set by you",
  nearUse: "use",
  nearUseYes: "yes",
  nearUseNo: "no",
  nearUseAuto: "auto",
  nearUseLabel: "{name}: use",
  nearUseHelp: "yes: always, no: never, auto: the shopping plan decides.",
  nearLegacy: "from the Stores note (store section)",
  nearOsmCredit: "Places and positions: © OpenStreetMap contributors",
  nearMapClose: "Close map",
  nearMapHint: "A tap on a pin switches “use” between yes and no.",
  nearNeeded:
    "The shopping plan still needs your place or a store. Enter a postcode or town and a radius and we take all matching stores nearby, or choose stores.",
  nearNeededButton: "Enter place and radius",
  edekaNoticeInfo:
    "EDEKA's terms of use forbid automatic reading and storing. By confirming, you fetch the offer page of your EDEKA market on your own responsibility.",
  reweNoticeInfo:
    "We found no rule on automated reading in REWE's terms of use, but REWE has not agreed. By confirming, you query the product search of your REWE market on your own responsibility: the number of the market and the name of every item of your shopping list go to REWE, one request per item.",
  nearNoteLidl:
    "Lidl: The price fetch then downloads the weekly flyer (about 70 to 85 MB a week) from endpoints.leaflets.schwarz and assets.leaflets.schwarz; only the flyer id and the offer region of your store are sent. On a phone or tablet only when you tap “Fetch prices”.",
};
