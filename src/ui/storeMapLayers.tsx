// The SVG layer of the stores map (issue #320): the radius circle, the route line with the stop numbers, the pins of the stops and of home.
// Drawn over the tiles with the same projection (src/mapView.ts), so a pan or a pinch moves everything together. Only the pins take pointer
// events (a tap toggles the stop, Enter and Space too); the rest lets a drag through to the map box. Names and addresses are untrusted text:
// they only ever reach `<title>` and attribute values through Preact, never HTML.
import { isLatLng, kmToPixels, type LatLng, type Size } from "../geo";
import { tr } from "../i18n";
import { chainInitials, project, routeNumbers, type MapView } from "../mapView";

export interface MapStop {
  id: string;
  chain: string;
  name: string;
  address?: string;
  lat: number;
  lng: number;
  /** Is the stop used for prices and the route? */
  used: boolean;
}

interface LayerProps {
  view: MapView;
  size: Size;
  home?: LatLng;
  radiusKm?: number;
  stops: readonly MapStop[];
  /** Ids of the used stops in visiting order; they get the numbers and the line. */
  route: readonly string[];
  roundTrip: boolean;
  colors: ReadonlyMap<string, string>;
  onToggle: (id: string) => void;
  /** A tap on a pin jumps to the store instead of switching it (the plan's map): the pin says so and is no switch. */
  jump?: boolean;
}

function Pin(p: {
  stop: MapStop;
  at: { x: number; y: number };
  color: string;
  n: number;
  jump?: boolean;
  onToggle: () => void;
}) {
  const { stop } = p;
  const label = tr(p.jump ? "mapStopLabelJump" : "mapStopLabel", {
    name: stop.name,
    state: tr(stop.used ? "mapUsed" : "mapUnused"),
  });
  const letters = chainInitials(stop.chain);
  const toggle = (e: Event) => {
    e.stopPropagation();
    p.onToggle();
  };
  return (
    <g
      class={`rz-map-pin ${stop.used ? "genutzt" : "frei"}`}
      transform={`translate(${p.at.x.toFixed(1)} ${p.at.y.toFixed(1)})`}
      role="button"
      tabindex={0}
      aria-pressed={p.jump ? undefined : stop.used}
      aria-label={label}
      data-stop={stop.id}
      onClick={toggle}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggle(e);
        }
      }}
    >
      <title>{stop.address ? `${stop.name}, ${stop.address}` : stop.name}</title>
      <circle class="rz-map-pin-hit" r="22" />
      <circle class="rz-map-pin-fokus" r="19" />
      {stop.used && <circle class="rz-map-pin-ring" r="17" style={{ stroke: p.color }} />}
      <circle class="rz-map-pin-kopf" r="13" style={stop.used ? { fill: p.color } : { stroke: p.color }} />
      <text
        class="rz-map-pin-text"
        y="0.5"
        style={stop.used ? undefined : { fill: p.color }}
        font-size={letters.length > 1 ? 10 : 12}
      >
        {letters}
      </text>
      {stop.used && p.n > 0 && (
        <g class="rz-map-pin-nr" transform="translate(12 -12)">
          <circle r="8" />
          <text y="0.5">{p.n}</text>
        </g>
      )}
    </g>
  );
}

function HomePin(p: { at: { x: number; y: number } }) {
  return (
    <g class="rz-map-home" transform={`translate(${p.at.x.toFixed(1)} ${p.at.y.toFixed(1)})`}>
      <title>{tr("mapHome")}</title>
      <circle r="13" />
      <path d="M-7 1.5 0 -6l7 7.5M-5 0v7h10V0" />
    </g>
  );
}

export function MapLayers(p: LayerProps) {
  const { view, size } = p;
  const at = (l: LatLng) => project(view, size, l);
  const stops = p.stops.filter((s) => isLatLng(s)); // a stop without usable coordinates is only in the list
  const byId = new Map(stops.map((s) => [s.id, s]));
  const number = routeNumbers(stops, p.route);
  const ordered = [...number.keys()].map((id) => byId.get(id)!);
  const line: LatLng[] = [...(p.home ? [p.home] : []), ...ordered, ...(p.home && p.roundTrip ? [p.home] : [])];
  const pts = line.map(at).map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`);
  const home = p.home ? at(p.home) : null;
  return (
    <svg class="rz-map-svg" width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`}>
      {home && p.radiusKm !== undefined && p.radiusKm > 0 && (
        <circle class="rz-map-radius" cx={home.x} cy={home.y} r={kmToPixels(p.radiusKm, p.home!.lat, view.zoom)} />
      )}
      {ordered.length > 0 && pts.length > 1 && (
        <>
          <polyline class="rz-map-route-rand" points={pts.join(" ")} />
          <polyline class="rz-map-route" points={pts.join(" ")} />
        </>
      )}
      {home && <HomePin at={home} />}
      {stops.map((s) => (
        <Pin
          key={s.id}
          stop={s}
          at={at(s)}
          color={p.colors.get(s.chain) ?? "#4b5563"}
          n={number.get(s.id) ?? 0}
          jump={p.jump}
          onToggle={() => p.onToggle(s.id)}
        />
      ))}
    </svg>
  );
}
