// The route of a shopping plan as the page shows it (issue #337, ADR 0012 D7): the stores of the plan in visiting order with a number, the road estimate of every leg
// (straight line times 1.3, minutes as a range at 60 to 40 km/h, always "ca." and "Luftlinie x 1,3"), the stores that are not on the route, the stops for the map
// and the data of the Google Maps link. The link itself is built on the tap (`routeLink`): the origin is only the place text on a computer. Pure, no Obsidian.
// Tested in tests/shopPlanRoute.test.ts.

import type { LatLng } from "./geo";
import { directionsUrl, driveMinutes, roadKm, type DirectionsLink, type PlacePoint } from "./geoRoute";
import type { PlanStore, ShopPlan } from "./shopPlanTypes";
import type { MapStop } from "./ui/storeMapLayers";

/** One leg of the road, estimated from the straight line: km (one decimal) and minutes as a range. */
export interface Leg {
  km: number;
  min: number;
  max: number;
}

export interface RouteStopView {
  /** The number on the route, from 1. */
  n: number;
  /** The id of the store of the plan (a chain). */
  id: string;
  chain: string;
  /** The stop's own name and address (untrusted text from the stops table, shown as text only). */
  name: string;
  address?: string;
  /** The leg from the previous stop (from home for the first). */
  leg: Leg;
}

export interface RouteView {
  stops: RouteStopView[];
  /** The leg from the last stop back home, and the whole round trip. */
  back: Leg;
  total: Leg;
  /** Stores of the plan that are not on the route (no position known): they cost the per-store cost and no km. */
  offRoute: string[];
  home: LatLng;
  /** The place as typed, for the origin of the link on a computer. */
  homeText?: string;
  /** What the map draws: the stops of the route and their ids in visiting order. */
  map: { stops: MapStop[]; route: string[] };
  /** The stops for the Google Maps link, in route order. */
  points: PlacePoint[];
}

const leg = (straight: number): Leg => {
  const { min, max } = driveMinutes(straight);
  return { km: Math.round(roadKm(straight) * 10) / 10, min, max };
};

type Placed = PlanStore & { stop: NonNullable<PlanStore["stop"]> };
const placed = (s: PlanStore): s is Placed => !!s.stop;

/** The route of a plan; null when the plan has none (no place, or no store with a position). */
export function routeView(
  plan: ShopPlan,
  home: LatLng | undefined,
  homeText: string | undefined,
  offRoute: string[],
): RouteView | null {
  const route = plan.route;
  if (!route || !home) return null;
  const byId = new Map(plan.stores.filter(placed).map((s) => [s.id, s]));
  const stops = route.order.flatMap((id, i): RouteStopView[] => {
    const s = byId.get(id);
    if (!s) return [];
    return [
      {
        n: i + 1,
        id,
        chain: s.name,
        name: s.stop.name,
        ...(s.stop.address ? { address: s.stop.address } : {}),
        leg: leg(route.legs[i] ?? 0),
      },
    ];
  });
  if (stops.length === 0) return null;
  const mapStops = stops.map((v): MapStop => {
    const at = (byId.get(v.id) as Placed).stop.at;
    return {
      id: v.id,
      chain: v.chain,
      name: v.name,
      ...(v.address ? { address: v.address } : {}),
      lat: at.lat,
      lng: at.lng,
      used: true,
    };
  });
  return {
    stops,
    back: leg(route.legs[route.legs.length - 1] ?? 0),
    total: leg(route.km),
    offRoute,
    home,
    ...(homeText ? { homeText } : {}),
    map: { stops: mapStops, route: stops.map((s) => s.id) },
    points: mapStops.map((m) => ({ address: m.address ?? null, lat: m.lat, lng: m.lng })),
  };
}

/**
 * The link for the "Route in Google Maps" button: the stops in route order (a phone takes the first four, a computer the first ten), the origin only on a computer
 * (the place text; on a phone Maps starts at the phone's own position and no home point is sent). `dropped`: stops that did not fit, for the hint
 * "link has the first N of M stops". null when no stop has a usable place.
 */
export function routeLink(route: RouteView, mobile: boolean): (DirectionsLink & { total: number }) | null {
  const link = directionsUrl({
    stops: route.points,
    ...(route.homeText ? { origin: { address: route.homeText } } : {}),
    mobile,
  });
  return link ? { ...link, total: route.points.length } : null;
}
