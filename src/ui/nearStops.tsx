// The stops under "Where do you shop?" (issue #330, ADR 0012 D4, D6): per chain the stops with distance from the place, `Use` as a clear
// toggle (yes, auto, no), the marks "not on the route" and "outside the radius", and "Show map" that mounts the map only on the tap (tiles
// only after it). The list is the alternative to the map for keyboards and screen readers: a tap on a pin writes the same Use through the same
// edit. Names and addresses are untrusted text, shown as text only. Part of the UI from src/ui/storesPage.tsx (Preact).
import { useId, useMemo, useState } from "preact/hooks";
import type { LatLng } from "../geo";
import { language, tr, type Key } from "../i18n";
import type { NearApi } from "../nearApi";
import {
  hasOsmStops,
  invalidStopCount,
  itemByMapId,
  mapStops,
  toggledUse,
  type StopGroup,
  type StopItem,
} from "../nearView";
import type { StopUse } from "../stops";
import { stopReason } from "../stopReason";
import { Icon } from "./icons";
import { StoreMap } from "./storeMap";
import type { HiddenStores } from "./useHiddenStores";
import type { NearEdit } from "./useNearEdit";

const USE_KEY = { yes: "nearUseYes", auto: "nearUseAuto", no: "nearUseNo" } as const satisfies Record<StopUse, Key>;
/** The map here shows the stores only; the route belongs to the shopping plan. */
const NO_ROUTE: readonly string[] = [];
const USES: StopUse[] = ["yes", "auto", "no"];

function UseToggle(p: { item: StopItem; busy: boolean; onUse: (it: StopItem, use: StopUse) => void }) {
  const { item } = p;
  return (
    <div class="rz-near-nutzen">
      <span class="rz-leise" aria-hidden="true">
        {tr("nearUse")}
      </span>
      <div class="rz-segment rz-segment-klein" role="radiogroup" aria-label={tr("nearUseLabel", { name: item.name })}>
        {USES.map((use) => (
          <button
            key={use}
            type="button"
            role="radio"
            aria-checked={item.use === use}
            class={item.use === use ? "an" : ""}
            aria-disabled={p.busy}
            data-use={use}
            onClick={() => item.use !== use && p.onUse(item, use)}
          >
            {tr(USE_KEY[use])}
          </button>
        ))}
      </div>
    </div>
  );
}

const km = (n: number): string =>
  n.toLocaleString(language() === "de" ? "de-DE" : "en-GB", { maximumFractionDigits: 1 });

function StopRow(p: {
  item: StopItem;
  busy: boolean;
  notFound: Readonly<Record<string, readonly string[]>>;
  placeKnown: boolean;
  onUse: (it: StopItem, use: StopUse) => void;
}) {
  const { item } = p;
  // Only a row of the table: a store section of the beta is not edited here, so "enter it again" does not fit it.
  const reason =
    item.row && item.notOnRoute ? stopReason(item, { notFound: p.notFound, placeKnown: p.placeKnown }) : undefined;
  return (
    <li
      class="rz-near-stop"
      data-stop-use={item.use}
      data-stop-chain={item.chainId}
      data-not-on-route={item.notOnRoute ? "" : undefined}
      tabIndex={-1}
    >
      <div class="rz-near-stop-text">
        <span class="rz-near-stop-name">{item.name || item.chain}</span>
        {item.address && <span class="rz-leise">{item.address}</span>}
        <span class="rz-near-marken">
          {item.km !== undefined && <span class="rz-leise">{tr("nearStopKm", { km: km(item.km) })}</span>}
          {item.notOnRoute && <span class="rz-near-marke">{tr("nearNotOnRoute")}</span>}
          {item.outside && <span class="rz-near-marke rz-near-marke-warn">{tr("nearOutside")}</span>}
        </span>
        {reason && (
          <span class="rz-leise" data-stop-reason={reason}>
            {tr(reason, { search: tr("nearSearch") })}
          </span>
        )}
      </div>
      {item.row ? (
        <UseToggle item={item} busy={p.busy} onUse={p.onUse} />
      ) : (
        <span class="rz-leise rz-near-alt">{tr("nearLegacy")}</span>
      )}
    </li>
  );
}

/** The map: nothing is asked for before "Show map"; closing it drops the pictures. */
function MapGate(p: {
  api: NearApi;
  home: LatLng;
  radius: number;
  groups: readonly StopGroup[];
  onToggle: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const stops = useMemo(() => mapStops(p.groups), [p.groups]);
  if (!open)
    return (
      <div class="rz-map-tor">
        <button type="button" class="rz-knopf" data-map-show onClick={() => setOpen(true)}>
          {tr("mapShow")}
        </button>
        <p class="rz-leise">{tr("mapShowHint")}</p>
      </div>
    );
  return (
    <div class="rz-near-karte">
      <StoreMap
        home={p.home}
        radiusKm={p.radius}
        stops={stops}
        route={NO_ROUTE}
        onToggle={p.onToggle}
        version={p.api.tiles.version}
        fetchTile={p.api.tiles.fetch}
      />
      <p class="rz-leise">{tr("nearMapHint")}</p>
      <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => setOpen(false)}>
        {tr("nearMapClose")}
      </button>
    </div>
  );
}

/** The line under the list that opens the stores outside the radius and closes them again (#672), a fold button with a turning chevron (design guide). */
function HiddenLine(p: { n: number; open: boolean; onToggle: () => void; id: string; blockId: string }) {
  const label = p.open ? tr("nearHiddenLess") : p.n === 1 ? tr("nearHiddenOne") : tr("nearHidden", { n: p.n });
  return (
    <button
      type="button"
      id={p.id}
      class="rz-ek-erledigt-knopf"
      data-hidden-stores
      aria-expanded={p.open}
      aria-controls={p.blockId}
      onClick={p.onToggle}
    >
      <Icon n="unten" large={18} className={p.open ? "auf" : ""} />
      {label}
    </button>
  );
}

/** The stops of a list by chain. */
function StopGroups(p: {
  groups: readonly StopGroup[];
  busy: boolean;
  notFound: Readonly<Record<string, readonly string[]>>;
  placeKnown: boolean;
  lidlRegion?: boolean;
  onUse: (it: StopItem, use: StopUse) => void;
}) {
  return (
    <>
      {p.groups.map((g) => (
        <section key={g.chainId} class="rz-near-kette" aria-label={g.chain} data-stop-group={g.chainId} tabIndex={-1}>
          <h3 class="rz-near-unter">{g.chain}</h3>
          {p.lidlRegion && g.chainId === "lidl" && (
            <p class="rz-hinweis" data-lidl-region>
              {tr("nearLidlRegion", { search: tr("nearSearch") })}
            </p>
          )}
          <ul class="rz-near-liste">
            {g.items.map((it) => (
              <StopRow
                key={it.key}
                item={it}
                busy={p.busy}
                notFound={p.notFound}
                placeKnown={p.placeKnown}
                onUse={p.onUse}
              />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export function NearStops(p: {
  api: NearApi;
  text: string;
  /** The stops of the note, grouped once by the section. */
  groups: readonly StopGroup[];
  home?: LatLng;
  radius: number;
  /** The ids the last store search of this place and radius looked for and did not find, per chain (src/searchState.ts). Unset: none. */
  notFound?: Readonly<Record<string, readonly string[]>>;
  /** The edits of the page: one at a time, what did not write is said. */
  edit: NearEdit;
  /** A Lidl stop in use has no known offer region: one line under the Lidl stops says the national flyer is used (#402). */
  lidlRegion?: boolean;
  /** The stores outside the radius: open or shut, and the split of the list (state of the section, so "Fix it" can open them). */
  hiddenStores: HiddenStores;
}) {
  const { edit } = p;
  const { open, shown, behind, hidden } = p.hiddenStores;
  const ids = useId();
  const [titleId, lineId, blockId, nameId] = [`${ids}-t`, `${ids}-line`, `${ids}-block`, `${ids}-name`];
  const invalid = useMemo(() => invalidStopCount(p.text), [p.text]);
  const write = (it: StopItem, use: StopUse) => {
    if (!it.row) return;
    p.hiddenStores.edited(it);
    void edit.run(
      { kind: "stopUse", raw: it.row.raw, nth: it.row.nth, use },
      `${it.name}: ${tr("nearUse")} ${tr(USE_KEY[use])}`,
    );
  };
  const listed = open ? p.groups : shown;
  const onMap = (id: string) => {
    const it = itemByMapId(listed, id);
    if (it) write(it, toggledUse(it.use));
  };
  const onMapStops = listed.some((g) => g.items.some((i) => i.mapId));
  const osm = hasOsmStops(listed);
  const lists = { busy: edit.busy, notFound: p.notFound ?? {}, placeKnown: !!p.home, onUse: write };
  return (
    <section class="rz-near-stops" aria-labelledby={titleId} data-near-stops tabIndex={-1}>
      <h2 id={titleId} class="rz-setup-unter">
        {tr("nearStopsTitle")}
      </h2>
      {p.groups.length === 0 ? (
        <p class="rz-ue-info">{tr("nearStopsEmpty")}</p>
      ) : shown.length === 0 && !open ? (
        <p class="rz-ue-info" data-none-shown>
          {tr("nearNoneShown", { search: tr("nearSearch") })}
        </p>
      ) : (
        <p class="rz-leise">{tr("nearUseHelp")}</p>
      )}
      {invalid > 0 && <p class="rz-hinweis rz-hinweis-warn">{tr("nearStopsInvalid", { n: invalid })}</p>}
      <StopGroups groups={shown} lidlRegion={p.lidlRegion} {...lists} />
      {hidden > 0 && (
        <HiddenLine
          id={lineId}
          blockId={blockId}
          n={hidden}
          open={open}
          onToggle={() => p.hiddenStores.setOpen(!open)}
        />
      )}
      {hidden > 0 && open && (
        <div id={blockId} role="region" aria-labelledby={nameId} data-hidden-block>
          <span id={nameId} class="rz-sr">
            {tr("nearHiddenRegion")}
          </span>
          <StopGroups groups={behind} {...lists} />
        </div>
      )}
      {osm && <p class="rz-leise">{tr("nearOsmCredit")}</p>}
      {p.home && onMapStops && <MapGate api={p.api} home={p.home} radius={p.radius} groups={listed} onToggle={onMap} />}
    </section>
  );
}
