// The route block of the page "Shopping plan" (#337, ADR 0012 D6, D7): the round trip in km and minutes (always "ca." and "Luftlinie × 1,3"), the button "Route in
// Google Maps" (a plain link, opened by the user's tap; what it sends is named under it) and "Karte zeigen" with the route on the map (nothing is loaded before the tap).
// Display only. Part of the UI from src/ui/shopPlanPage.tsx (Preact).
import { useRef, useState } from "preact/hooks";
import { locale, tr } from "../i18n";
import { routeLink, type Leg, type RouteView } from "../shopPlanRoute";
import type { TileFetch } from "../tileLoader";
import { StoreMap } from "./storeMap";

/** What the page needs for the map and the link: the plugin's version (the tiles' User-Agent), the tile transport and whether this is a phone or tablet. */
export interface RouteKit {
  version: string;
  fetchTile: TileFetch;
  mobile: boolean;
}

const km = (n: number): string => n.toLocaleString(locale(), { maximumFractionDigits: 1, minimumFractionDigits: 0 });

/** "ca. 8,7 km, ca. 10–14 Min." */
export const legText = (leg: Leg): string => tr("shopRouteLeg", { km: km(leg.km), min: leg.min, max: leg.max });

/** The map, shown after the user's tap; a tap on a pin jumps to the store's section of the plan. */
function RouteMap({ route, kit }: { route: RouteView; kit: RouteKit }) {
  const [open, setOpen] = useState(false);
  const here = useRef<HTMLDivElement>(null);
  if (!open)
    return (
      <div class="rz-map-tor" ref={here}>
        <button type="button" class="rz-knopf" data-map-show onClick={() => setOpen(true)}>
          {tr("mapShow")}
        </button>
        <p class="rz-leise">{tr("mapShowHint")}</p>
      </div>
    );
  const jump = (id: string): void => {
    const n = route.stops.find((s) => s.id === id)?.n;
    // The store's section of this page (a second open plan has its own): looked up inside the page's own container, not in the whole document.
    const page = here.current?.closest(".rz-sp");
    page?.querySelector<HTMLElement>(`[data-sp-laden="${n}"]`)?.scrollIntoView({ block: "start" });
  };
  return (
    <div class="rz-sp-karte" ref={here}>
      <StoreMap
        home={route.home}
        stops={route.map.stops}
        route={route.map.route}
        roundTrip
        onToggle={jump}
        jump
        version={kit.version}
        fetchTile={kit.fetchTile}
      />
      <p class="rz-leise">{tr("shopRouteMapHint")}</p>
      <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => setOpen(false)}>
        {tr("shopRouteMapOpen")}
      </button>
    </div>
  );
}

export function RouteBlock({ route, kit }: { route: RouteView; kit?: RouteKit }) {
  // Without the kit nothing is known about the device: the cautious default is the phone's link, which leaves the place out.
  const mobile = kit?.mobile ?? true;
  const link = routeLink(route, mobile);
  return (
    <section class="rz-sp-route" aria-labelledby="rz-sp-route-titel">
      <h2 class="rz-sp-kopf" id="rz-sp-route-titel">
        {tr("shopRouteTitle")}
      </h2>
      <p class="rz-sp-route-summe">
        {tr("shopRouteTotal", {
          km: km(route.total.km),
          min: route.total.min,
          max: route.total.max,
        })}
      </p>
      <p class="rz-leise">{tr("shopRouteBack", { km: km(route.back.km), min: route.back.min, max: route.back.max })}</p>
      {link && (
        <p class="rz-sp-route-knopf">
          <a class="rz-knopf" href={link.url} target="_blank" rel="noopener noreferrer" data-maps-link>
            {tr("shopRouteMaps")}
          </a>
        </p>
      )}
      {link && link.dropped > 0 && (
        <p class="rz-leise" data-link-cut>
          {tr("shopRouteCut", { used: link.used, total: link.total })}
        </p>
      )}
      {link && <p class="rz-leise">{tr(mobile ? "shopRouteMapsHintPhone" : "shopRouteMapsHintDesktop")}</p>}
      {kit && <RouteMap route={route} kit={kit} />}
    </section>
  );
}
