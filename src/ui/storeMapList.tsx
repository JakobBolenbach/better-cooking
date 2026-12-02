// The plain list of the stops under the stores map (issue #320): the same stops with the same toggle as the pins, for keyboards, screen readers
// and for a map that did not load. Names and addresses are untrusted text, shown as text only.
import { tr } from "../i18n";
import { chainInitials, routeNumbers } from "../mapView";
import type { MapStop } from "./storeMapLayers";

export function StopList(p: {
  stops: readonly MapStop[];
  route: readonly string[];
  colors: ReadonlyMap<string, string>;
  onToggle: (id: string) => void;
}) {
  if (p.stops.length === 0) return null;
  const numbers = routeNumbers(p.stops, p.route);
  return (
    <section class="rz-map-liste" aria-label={tr("mapListTitle")}>
      <h3 class="rz-map-liste-kopf">{tr("mapListTitle")}</h3>
      <ul>
        {p.stops.map((s) => {
          const n = numbers.get(s.id) ?? 0;
          return (
            <li key={s.id}>
              <label class="rz-map-zeile">
                <input
                  type="checkbox"
                  checked={s.used}
                  aria-label={`${s.name}: ${tr("mapUse")}`}
                  onChange={() => p.onToggle(s.id)}
                />
                <span
                  class="rz-map-marke"
                  style={{ background: p.colors.get(s.chain) ?? "#4b5563" }}
                  aria-hidden="true"
                >
                  {chainInitials(s.chain)}
                </span>
                <span class="rz-map-text">
                  <span class="rz-map-name">{s.name}</span>
                  {s.address && <span class="rz-leise">{s.address}</span>}
                </span>
                {n > 0 && <span class="rz-map-nr">{tr("mapRouteStop", { n })}</span>}
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
