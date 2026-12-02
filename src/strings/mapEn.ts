// English strings of the stores map (#320); see src/strings/mapDe.ts.
import type { mapDe } from "./mapDe";

export const mapEn: Record<keyof typeof mapDe, string> = {
  mapRadius: "about {min}–{max} min by car",
  mapShow: "Show map",
  mapShowHint:
    "The map loads its tiles from OpenStreetMap (tile.openstreetmap.org). Your IP address and the area you look at go there. Nothing is loaded until you show the map.",
  mapLabel: "Map of the stores",
  mapZoomIn: "Zoom in",
  mapZoomOut: "Zoom out",
  mapAttribution: "© OpenStreetMap",
  mapAttributionLabel: "Map data from OpenStreetMap, copyright and license",
  mapHome: "Home",
  mapBlocked: "OpenStreetMap is not serving tiles right now (access blocked). The stores are in the list below.",
  mapNoTiles: "The map tiles could not be loaded. The stores are in the list below.",
  mapEmpty:
    "The stores have no known position yet, so there is nothing to show on the map. They are in the list below.",
  mapListTitle: "Stores on the map",
  mapUse: "Use for the route",
  mapUsed: "used",
  mapUnused: "not used",
  mapStopLabel: "{name}, {state}. Tap to switch.",
  mapStopLabelJump: "{name}, {state}. Tap to jump to the store in the list.",
  mapRouteStop: "Stop {n}",
};
