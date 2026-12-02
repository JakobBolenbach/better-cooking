// The stores map (issue #320, ADR 0012 "Stores on a map"): a small slippy map of our own (no map library), OpenStreetMap tiles through
// src/tileLoader.ts, SVG layers for home, radius, route and stops (src/ui/storeMapLayers.tsx), pan/pinch/wheel (src/ui/storeMapGestures.ts), and
// below it a plain list of the same stops with the same toggle (src/ui/storeMapList.tsx). The page "Shopping plan" shows it with the route (src/ui/shopPlanRoute.tsx).
// - `StoreMapGate` is what a page shows: a button "Show map" and the list. Tiles are only asked for after the tap, and only the tiles of the
//   view; closing the map (the component leaves the page) ends its loader.
// - The box is `width: 100%; max-width: 100%; overflow: hidden`: it never widens the page (src/plugin.css, the overflow guard of dev/e2e).
// - "© OpenStreetMap" (link to the copyright page) is always shown at the bottom right; the zoom buttons sit at the top left.
// - Dark mode: a CSS filter on the tile layer only (src/plugin.css).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { circleExtent, clampZoom, fitBounds, isLatLng, type LatLng, type Size } from "../geo";
import { tr } from "../i18n";
import { chainColors, tilePlacements, zoomAt, type MapView } from "../mapView";
import { createTileLoader, sessionTileStore, type TileFetch, type TileLoader, type TileStore } from "../tileLoader";
import { Icon } from "./icons";
import { MapLayers, type MapStop } from "./storeMapLayers";
import { StopList } from "./storeMapList";
import { useMapGestures } from "./storeMapGestures";

export type { MapStop } from "./storeMapLayers";

export interface StoreMapProps {
  home?: LatLng;
  /** Radius around home in km; the circle is drawn and the first view fits it. */
  radiusKm?: number;
  stops: readonly MapStop[];
  /** Ids of the used stops in visiting order. */
  route: readonly string[];
  roundTrip?: boolean;
  onToggle: (id: string) => void;
  /** A tap on a pin jumps to the store (the plan's map) instead of switching it. */
  jump?: boolean;
  /** Plugin version for the User-Agent of the tile requests. */
  version: string;
  /** The transport of the tile requests: `obsidianTileFetch` in the plugin, a stand-in in tests and the preview. */
  fetchTile: TileFetch;
  /** The cache of tile bytes; the session store of the plugin by default (so closing and opening the map does not load every tile again). */
  store?: TileStore;
}

/** The first view: home, the radius and every stop with a coordinate. null when there is nothing to show. */
export function firstView(p: Pick<StoreMapProps, "home" | "radiusKm" | "stops">, size: Size): MapView | null {
  const pts: LatLng[] = [...p.stops.filter(isLatLng)];
  if (p.home && isLatLng(p.home)) {
    pts.push(p.home);
    if (p.radiusKm) pts.push(...circleExtent(p.home, p.radiusKm));
  }
  const fit = fitBounds(pts, size, 56);
  return fit ? { center: fit.center, zoom: clampZoom(fit.zoom) } : null;
}

function Tiles(p: { view: MapView; size: Size; loader: TileLoader }) {
  const { tiles } = tilePlacements(p.view, p.size, window.devicePixelRatio || 1);
  return (
    <div class="rz-map-kacheln" aria-hidden="true">
      {tiles.map((t) => {
        const url = p.loader.url(t.key);
        return url ? (
          <img
            key={`${t.key.z}/${t.key.x}/${t.key.y}`}
            src={url}
            alt=""
            draggable={false}
            style={{ left: `${t.left}px`, top: `${t.top}px`, width: `${t.width}px`, height: `${t.height}px` }}
          />
        ) : null;
      })}
    </div>
  );
}

export function StoreMap(p: StoreMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  const [view, setView] = useState<MapView | null>(null);
  const [, redraw] = useState(0);
  const now = useRef<{ view: MapView; size: Size } | null>(null);
  const touched = useRef(false); // the user panned or zoomed: the view is theirs, a new size no longer refits it
  const loader = useMemo(
    () => createTileLoader({ version: p.version, fetch: p.fetchTile, store: p.store ?? sessionTileStore }),
    [],
  );
  const colors = useMemo(() => chainColors(p.stops.map((s) => s.chain)), [p.stops]);

  useEffect(() => {
    const off = loader.subscribe(() => redraw((n) => n + 1));
    return () => {
      off();
      loader.dispose();
    };
  }, [loader]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize((o) => (o.w === r.width && o.h === r.height ? o : { w: r.width, h: r.height }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // While there is no view yet, the data may still arrive (home, stops after the map was opened): try again when it does.
  useEffect(() => {
    if (!view && size.w > 0) setView(firstView(p, size));
  }, [size, view, p.home, p.radiusKm, p.stops]);

  // The box changed its size (rotation, split pane): fit the first view again as long as the user has not moved the map.
  useEffect(() => {
    if (view && !touched.current && size.w > 0) setView(firstView(p, size));
  }, [size.w, size.h]);

  now.current = view && size.w > 0 ? { view, size } : null;
  // `set` also updates the ref at once, so that two events before the next render (a pinch ending) start from the newest view.
  const host = useMemo(
    () => ({
      box,
      get: () => now.current,
      set: (v: MapView) => {
        touched.current = true;
        if (now.current) now.current = { ...now.current, view: v };
        setView(v);
      },
    }),
    [],
  );
  useMapGestures(host);

  useEffect(() => {
    if (!view || size.w === 0) return;
    loader.show(tilePlacements(view, size).tiles.map((t) => t.key));
  }, [loader, view, size]);

  const step = (d: number) => {
    if (!view) return;
    touched.current = true;
    setView(zoomAt(view, size, { x: size.w / 2, y: size.h / 2 }, Math.round(view.zoom) + d));
  };
  const blocked = loader.state() === "blocked";
  const failed =
    !blocked && loader.failed() > 0 && !!view && !tilePlacements(view, size).tiles.some((t) => loader.url(t.key));
  return (
    <div
      ref={box}
      class="rz-map"
      role="group"
      aria-label={tr("mapLabel")}
      tabindex={0}
      data-zoom={view ? Math.round(view.zoom) : undefined}
    >
      {size.w > 0 && !view && <p class="rz-map-hinweis rz-map-leer">{tr("mapEmpty")}</p>}
      {view && size.w > 0 && (
        <>
          <Tiles view={view} size={size} loader={loader} />
          <MapLayers
            view={view}
            size={size}
            home={p.home}
            radiusKm={p.radiusKm}
            stops={p.stops}
            route={p.route}
            roundTrip={p.roundTrip ?? true}
            colors={colors}
            onToggle={p.onToggle}
            jump={p.jump}
          />
        </>
      )}
      <div class="rz-map-zoom" data-map-ui>
        <button type="button" class="rz-map-zoom-knopf" aria-label={tr("mapZoomIn")} onClick={() => step(1)}>
          <Icon n="plus" large={18} />
        </button>
        <button type="button" class="rz-map-zoom-knopf" aria-label={tr("mapZoomOut")} onClick={() => step(-1)}>
          <Icon n="minus" large={18} />
        </button>
      </div>
      {(blocked || failed) && (
        <p class="rz-map-hinweis" role="status">
          {tr(blocked ? "mapBlocked" : "mapNoTiles")}
        </p>
      )}
      <a
        class="rz-map-quelle"
        data-map-ui
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noopener noreferrer"
        aria-label={tr("mapAttributionLabel")}
      >
        {tr("mapAttribution")}
      </a>
    </div>
  );
}

/** What a page shows: the button "Show map" until the user taps it, then the map; the list of the stops is always there below. */
export function StoreMapGate(p: StoreMapProps & { startOpen?: boolean }) {
  const [open, setOpen] = useState(!!p.startOpen);
  return (
    <section class="rz-map-bereich">
      {open ? (
        <StoreMap {...p} />
      ) : (
        <div class="rz-map-tor">
          <button type="button" class="rz-knopf" data-map-show onClick={() => setOpen(true)}>
            {tr("mapShow")}
          </button>
          <p class="rz-leise">{tr("mapShowHint")}</p>
        </div>
      )}
      <StopList
        stops={p.stops}
        route={p.route}
        colors={chainColors(p.stops.map((s) => s.chain))}
        onToggle={p.onToggle}
      />
    </section>
  );
}
