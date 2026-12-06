// "Where do you shop?" on the page "Stores & prices" (issue #330, ADR 0012 D2, D3, D5, owner input 5 and 7): the place (a postcode or town, "Look up
// place" gives candidates from Photon to pick one), the radius as chips, the chains to search, the note of the first search and the main button
// "Search stores nearby". Network only on those two taps. The result and the list of stops are under it (src/ui/nearResult.tsx,
// src/ui/nearStops.tsx). Part of the UI from src/ui/storesPage.tsx (Preact).
import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { CHAINS, RADIUS_CHAINS } from "../chains";
import { radiusLabel } from "../geoRoute";
import { tr } from "../i18n";
import { searchHosts } from "../nearHosts";
import { failKey, whyKey } from "../nearView";
import { NOT_SEARCHABLE } from "../radiusSearch";
import type { GateHolder } from "../requestGate";
import { RADII, type Place } from "../storesPlace";
import { Icon } from "./icons";
import { Field } from "./storesFields";
import type { Message, Near } from "./useNear";

const say = (m: Message): string => tr(m.key, m.reason ? { why: tr(failKey(m.reason)).replace(/\.$/, "") } : undefined);

function Candidates(p: { near: Near; locked: boolean }) {
  const { near } = p;
  if (!near.candidates.length) return null;
  return (
    <div class="rz-near-treffer" role="group" aria-label={tr("nearPick")}>
      <p class="rz-leise">{tr("nearPick")}</p>
      {near.offline && <p class="rz-hinweis rz-hinweis-warn">{tr("nearPlaceOffline")}</p>}
      <ul>
        {near.candidates.map((c) => (
          <li key={`${c.label}|${c.lat}|${c.lng}`}>
            <button
              type="button"
              class="rz-knopf"
              data-candidate
              aria-disabled={p.locked}
              onClick={() => void near.pick(c)}
            >
              {c.label}
            </button>
          </li>
        ))}
      </ul>
      <p class="rz-leise">{tr("nearOsmCredit")}</p>
    </div>
  );
}

function Radius(p: { place: Place; locked: boolean; onRadius: (km: number) => void }) {
  return (
    <fieldset class="rz-near-umkreis">
      <legend class="rz-feld-name">{tr("nearRadius")}</legend>
      <div class="rz-near-chips" role="radiogroup" aria-label={tr("nearRadius")}>
        {RADII.map((km) => {
          const on = p.place.radius === km;
          return (
            <button
              key={km}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={`${tr("nearRadiusChip", { km })}, ${radiusLabel(km)}`}
              class={`rz-near-chip${on ? " an" : ""}`}
              data-radius={km}
              aria-disabled={p.locked}
              onClick={() => {
                if (!p.locked) p.onRadius(km);
              }}
            >
              {tr("nearRadiusChip", { km })}
            </button>
          );
        })}
      </div>
      <p class="rz-leise rz-near-fahrt">
        {tr("nearRadiusChip", { km: p.place.radius })}: {radiusLabel(p.place.radius)}. {tr("nearRadiusNote")}
      </p>
    </fieldset>
  );
}

function Chains(p: { near: Near }) {
  return (
    <>
      <fieldset class="rz-sp-laeden rz-near-ketten">
        <legend class="rz-feld-name">{tr("nearChains")}</legend>
        {RADIUS_CHAINS.map((c) => (
          <label key={c.id} class="rz-haken-zeile rz-sp-wahl">
            <input type="checkbox" checked={p.near.ticked.includes(c.id)} onChange={() => p.near.toggle(c.id)} />
            {c.name}
          </label>
        ))}
      </fieldset>
      <section class="rz-near-nicht" aria-label={tr("nearNotSearched")}>
        <p class="rz-leise rz-near-nicht-kopf">{tr("nearNotSearched")}</p>
        <ul>
          {NOT_SEARCHABLE.map((n) => (
            <li key={n.id} class="rz-leise">
              <strong>{n.name}</strong>: {tr(whyKey(n.why))}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** The note of the first search: the servers asked, what depends on the place, the sizes. Shown once per device, before the first search. */
function Notice(p: { near: Near }) {
  const yes = useRef<HTMLButtonElement>(null);
  // The note appears above the button that was tapped, so it is brought into view and its button is focused (like the note of the price fetch).
  useEffect(() => {
    yes.current?.scrollIntoView({ block: "center" });
    yes.current?.focus({ preventScroll: true });
  }, []);
  const hosts = searchHosts(p.near.ticked);
  return (
    <section class="rz-holen rz-holen-frage" role="group" aria-labelledby="rz-near-notiz-t" data-near-notice>
      <h3 id="rz-near-notiz-t" class="rz-setup-unter">
        {tr("nearNoticeTitle")}
      </h3>
      <p>{tr("nearNoticeIntro")}</p>
      <p class="rz-holen-kopf">{tr("nearNoticeHosts")}</p>
      <ul class="rz-holen-liste">
        {hosts.map((h) => (
          <li key={h.name}>
            <span>{h.name}</span>
            <span class="rz-leise">{h.hosts.join(", ")}</span>
          </li>
        ))}
      </ul>
      <p>{tr("nearNoticeSent")}</p>
      <p>{tr("nearNoticeSize")}</p>
      <div class="rz-holen-knoepfe">
        <button
          type="button"
          class="rz-knopf rz-knopf-haupt"
          data-near-yes
          ref={yes}
          onClick={() => void p.near.accept()}
        >
          {tr("nearNoticeYes")}
        </button>
        <button type="button" class="rz-knopf" onClick={p.near.decline}>
          {tr("nearNoticeNo")}
        </button>
      </div>
    </section>
  );
}

function PlaceForm(p: { near: Near }) {
  const { near } = p;
  return (
    <form
      class="rz-near-ort"
      onSubmit={(e) => {
        e.preventDefault();
        void near.lookup();
      }}
      noValidate
    >
      <Field
        id="rz-near-ort"
        label={tr("nearPlaceLabel")}
        value={near.typed}
        onInput={near.setTyped}
        hint={tr("nearPlaceHint")}
        error={near.placeSays ? say(near.placeSays) : undefined}
      />
      <div class="rz-la-knoepfe">
        <button type="submit" class="rz-knopf" aria-disabled={near.looking || near.searching}>
          {tr("nearLookup")}
        </button>
      </div>
      {near.looking && (
        <p class="rz-leise" role="status">
          {tr("nearLookingUp")}
        </p>
      )}
    </form>
  );
}

/** Why the buttons are off while someone else holds the gate: a price fetch, or a store search of a panel that is gone or of another block. */
function HolderHint(p: { holder?: GateHolder | null; quiet: boolean }) {
  if (p.holder === "fetch")
    return (
      <p class="rz-leise" role="status">
        {tr("nearFetching")}
      </p>
    );
  if (p.holder === "search" && !p.quiet)
    return (
      <p class="rz-leise" role="status" data-near-search-on>
        {tr("nearSearchOn")}
      </p>
    );
  return null;
}

export function NearBlock(p: {
  place: Place;
  near: Near;
  onCancel: () => void;
  /** Who holds the shared request gate (#300): a price fetch or a store search (of another block, or of a panel that is gone). The button waits and the block says why. */
  holder?: GateHolder | null;
  /** The result of a search, drawn under the button. */
  children?: ComponentChildren;
}) {
  const { near, place } = p;
  // A search that is on but not this block's own (a panel that is gone, or another block) can still be cancelled: the cancel stops the service.
  const foreignSearch = p.holder === "search" && !near.searching;
  return (
    <section class="rz-near" id="rz-near" aria-labelledby="rz-near-titel" data-near>
      <h2 id="rz-near-titel" class="rz-setup-unter">
        {tr("nearTitle")}
      </h2>
      <p class="rz-leise">{tr("nearIntro")}</p>
      {place.invalid.length > 0 && <p class="rz-hinweis rz-hinweis-warn">{tr("nearPlaceInvalid")}</p>}
      <PlaceForm near={near} />
      <Candidates near={near} locked={near.searching} />
      <p class="rz-near-ort-ist" role="status" data-place={place.coords ? "set" : "unset"}>
        {place.coords && place.text ? tr("nearPlaceSet", { text: place.text }) : tr("nearPlaceNotSet")}
      </p>
      <Radius place={place} locked={near.searching || p.holder != null} onRadius={(km) => void near.setRadius(km)} />
      <Chains near={near} />
      {near.notice && <Notice near={near} />}
      <HolderHint holder={p.holder} quiet={near.searching || near.looking} />
      <div class="rz-la-knoepfe">
        <button
          type="button"
          class="rz-knopf rz-knopf-haupt"
          data-near-search
          aria-disabled={near.searching || near.looking || p.holder != null || near.notice}
          onClick={() => {
            if (!p.holder) void near.search();
          }}
        >
          <Icon n="suche" large={15} /> {tr("nearSearch")}
        </button>
        {(near.searching || foreignSearch) && (
          <button type="button" class="rz-knopf" data-near-cancel onClick={p.onCancel}>
            {tr("nearCancel")}
          </button>
        )}
      </div>
      {near.searching && near.asking && (
        <p class="rz-leise" role="status">
          {tr("nearAsking", { chain: CHAINS.find((c) => c.id === near.asking)?.name ?? "" })}
        </p>
      )}
      {near.says && (
        <p class="rz-hinweis" role="status">
          {say(near.says)}
        </p>
      )}
      {p.children}
    </section>
  );
}
