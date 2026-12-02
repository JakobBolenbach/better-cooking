// English strings of the route and the reference prices on the page "Shopping plan" (#337); see src/strings/routeDe.ts.
import type { routeDe } from "./routeDe";

export const routeEn: Record<keyof typeof routeDe, string> = {
  shopRouteTitle: "Route",
  shopRouteTotal: "Round trip about {km} km, about {min}–{max} min (straight line × 1.3)",
  shopRouteLeg: "about {km} km, about {min}–{max} min",
  shopRouteBack: "Back home: about {km} km, about {min}–{max} min",
  shopRouteMaps: "Route in Google Maps",
  shopRouteMapsHintPhone:
    "When you tap, the store addresses go to Google. Maps starts at your position, your place is not sent.",
  shopRouteMapsHintDesktop: "When you tap, the store addresses and your place (as the start) go to Google.",
  shopRouteCut: "Link has the first {used} of {total} stops",
  shopRouteOff:
    '{stores}: no position known, not on the route. The drive there is not counted. Add a branch with an address under "Stores & prices".',
  shopRouteOffHand:
    "{stores}: no position known, not on the route. The drive there is counted with your distance entry (there and back).",
  shopPlanMarketNote: "Prices of {market}; the route goes to this branch. Offers can differ there.",
  shopPlanSearchFailed:
    '{stores}: search failed, not planned here. Search again under "Stores & prices" or add a branch.',
  shopRouteOffMark: "Not on the route",
  shopPlanBuyAtN: "{n}. Buy at {store}",
  shopRouteMapOpen: "Close map",
  shopRouteMapHint: "Tapping a store jumps to its list. The route follows the order of the plan (straight lines).",
  shopRefTitle: "Reference prices (estimated)",
  shopRefIntro:
    "No chain in the plan has a price for these ingredients. The reference price is the regular price at another chain, only an estimate, and not in the plan's total.",
  shopRefPrice: "≈ {sum}",
  shopRefSum: "Reference prices about {sum}",
  shopRefTotal: "With reference prices about {sum}, of which estimated {est}",
  shopRefSource: "reference price ({chain})",
  shopPlanRegularOn: "regular price, as of {date}",
  shopPlanEmptyPlaceOnly:
    'Your place is set, but there are no stores yet. Search for stores nearby under "Stores & prices", or add a few stores: then the plan can compare.',
  shopPlanEmptyNoPlace:
    'No stores and no place yet. Add a few stores under "Stores & prices", or enter your place there and search for stores nearby: then the plan can compare.',
};
