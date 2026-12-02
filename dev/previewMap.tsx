// The page ?karte=1 of the preview (#320): the stores map with a made-up home in Köln, a 15 km radius and eight made-up stores of four chains,
// three of them used with a route. Tiles are placeholders (dev/previewMapTiles.ts), so nothing is loaded. ?karte=gesperrt: the tile server
// answers "blocked"; ?karte=zu: the button before the tap; ?karte=leer: no home and no coordinates (the empty state).
import { h, render } from "preact";
import { useState } from "preact/hooks";
import { haversineKm } from "../src/geo";
import { directionsUrl, driveMinutes, radiusLabel, roadKm, routeOrder } from "../src/geoRoute";
import { setLanguage } from "../src/i18n";
import type { TileFetch } from "../src/tileLoader";
import { StoreMapGate, type MapStop } from "../src/ui/storeMap";
import { placeholderFetch } from "./previewMapTiles";

const HOME = { lat: 50.9375, lng: 6.9603 };
const RADIUS_KM = 15;

/** Made-up stores (no real addresses): names, streets and numbers are invented. */
const STOPS: MapStop[] = [
  {
    id: "as1",
    chain: "Aldi Süd",
    name: "Aldi Süd Beispielweg",
    address: "Beispielweg 4, 50823 Köln",
    lat: 50.951,
    lng: 6.917,
    used: true,
  },
  {
    id: "as2",
    chain: "Aldi Süd",
    name: "Aldi Süd Musterring",
    address: "Musterring 21, 50968 Köln",
    lat: 50.902,
    lng: 6.989,
    used: false,
  },
  {
    id: "li1",
    chain: "Lidl",
    name: "Lidl Probeallee",
    address: "Probeallee 7, 50737 Köln",
    lat: 50.968,
    lng: 6.981,
    used: true,
  },
  {
    id: "li2",
    chain: "Lidl",
    name: "Lidl Testplatz",
    address: "Testplatz 2, 50996 Köln",
    lat: 50.875,
    lng: 6.93,
    used: false,
  },
  {
    id: "pe1",
    chain: "Penny",
    name: "Penny Demostraße",
    address: "Demostraße 15, 51107 Köln",
    lat: 50.928,
    lng: 7.04,
    used: true,
  },
  {
    id: "pe2",
    chain: "Penny",
    name: "Penny Fantasieweg",
    address: "Fantasieweg 9, 50739 Köln",
    lat: 51.015,
    lng: 6.9,
    used: false,
  },
  {
    id: "ka1",
    chain: "Kaufland",
    name: "Kaufland Modellstraße",
    address: "Modellstraße 30, 51143 Köln",
    lat: 50.85,
    lng: 7.1,
    used: false,
  },
  {
    id: "ka2",
    chain: "Kaufland",
    name: "Kaufland Skizzenweg",
    address: "Skizzenweg 3, 51061 Köln",
    lat: 51.03,
    lng: 7.05,
    used: false,
  },
];

const blocked: TileFetch = () =>
  Promise.resolve({
    status: 200,
    headers: { "x-blocked": "Access denied", "content-type": "image/png" },
    body: new ArrayBuffer(10),
  });

function MapPage(p: { open: boolean; fetchTile: TileFetch; english: boolean; empty: boolean }) {
  const [used, setUsed] = useState(new Set(STOPS.filter((s) => s.used).map((s) => s.id)));
  const stops = STOPS.map((s) => ({ ...s, used: used.has(s.id), ...(p.empty ? { lat: NaN, lng: NaN } : {}) }));
  const route = routeOrder(
    HOME,
    stops.filter((s) => s.used),
    true,
  );
  const link = directionsUrl({ stops: route.order, origin: HOME, end: HOME, mobile: false });
  const minutes = driveMinutes(route.km);
  const toggle = (id: string) =>
    setUsed((o) => {
      const n = new Set(o);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  return (
    <div
      class="rz-map-vorschau"
      style={{ padding: "16px", maxWidth: "760px", margin: "0 auto", boxSizing: "border-box" }}
    >
      <h2 style={{ margin: "0 0 4px" }}>{p.english ? "Stores on a map" : "Läden auf der Karte"}</h2>
      <p class="rz-leise" style={{ margin: "0 0 12px" }}>
        {p.english ? "Radius" : "Umkreis"} {RADIUS_KM} km, {radiusLabel(RADIUS_KM)}. {p.english ? "Route" : "Route"}:{" "}
        {route.km.toFixed(1)} km {p.english ? "straight" : "Luftlinie"}, ca. {roadKm(route.km).toFixed(0)} km,{" "}
        {minutes.min}–{minutes.max} min. {Math.round(haversineKm(HOME, STOPS[0]))} km{" "}
        {p.english ? "to the first store" : "zum ersten Laden"}.
      </p>
      <StoreMapGate
        home={p.empty ? undefined : HOME}
        radiusKm={RADIUS_KM}
        stops={stops}
        route={route.order.map((s) => s.id)}
        roundTrip
        onToggle={toggle}
        version="1.2.0-beta.5"
        fetchTile={p.fetchTile}
        startOpen={p.open}
      />
      {link && (
        <p style={{ margin: "12px 0 0", overflowWrap: "anywhere" }}>
          <a class="rz-knopf" href={link.url} target="_blank" rel="noopener noreferrer">
            {p.english ? "Route in Google Maps" : "Route in Google Maps"}
          </a>
        </p>
      )}
    </div>
  );
}

export function renderMapPreview(root: HTMLElement, q: URLSearchParams): void {
  const mode = q.get("karte");
  const english = q.get("lang") === "en";
  setLanguage(english ? "en" : "de");
  render(
    h(MapPage, {
      open: mode !== "zu",
      fetchTile: mode === "gesperrt" ? blocked : placeholderFetch,
      english,
      empty: mode === "leer",
    }),
    root,
  );
}
