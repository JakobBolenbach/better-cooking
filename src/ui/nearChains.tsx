// "Chains to search" under "Where do you shop?" (issue #330, owner decisions 15.12.2026 and 16.12.2026, #645, #661): one tick per chain of the radius search, REWE and EDEKA among them,
// all plain ticks that can be set at once, and the list of the chains that cannot be searched. The tap on the search is the consent: while REWE or EDEKA is ticked, `SearchNote` says
// right above the button what goes where (src/nearOwn.ts). REWE needs a postcode: while it is ticked and the place has none, a line says what helps.
// Part of the UI from src/ui/nearBlock.tsx (Preact).
import { RADIUS_CHAINS } from "../chains";
import type { ChainId } from "../chains/types";
import { tr } from "../i18n";
import { searchNote } from "../nearOwn";
import { whyKey } from "../nearView";
import { NOT_SEARCHABLE } from "../radiusSearch";
import type { Near } from "./useNear";

/**
 * What goes where while REWE or EDEKA is ticked (what the search sends, what the price fetch then does with the markets found, the risk), one quiet block right above the
 * search button, or inside the first-run notice of the search while that is open; nothing otherwise.
 */
/** `id` is the one the search button is described by (one per block, so two blocks on a page never share it). */
export function SearchNote(p: { ticked: readonly ChainId[]; id: string }) {
  const keys = searchNote(p.ticked);
  if (!keys.length) return null;
  return (
    <div id={p.id} class="rz-leise rz-near-suche-info" data-search-note>
      {keys.map((k) => (
        <p key={k}>{tr(k)}</p>
      ))}
    </div>
  );
}

export function Chains(p: {
  near: Near;
  /** The place has a postcode (saved with it, or in its text): REWE can be asked. */
  hasPostcode: boolean;
  /** The place is set: the line about the missing postcode makes sense only then. */
  placeSet: boolean;
}) {
  const { near } = p;
  const rewe = near.ticked.includes("rewe");
  return (
    <>
      <fieldset class="rz-sp-laeden rz-near-ketten">
        <legend class="rz-feld-name">{tr("nearChains")}</legend>
        {RADIUS_CHAINS.map((c) => (
          <label key={c.id} class="rz-haken-zeile rz-sp-wahl">
            <input
              type="checkbox"
              checked={near.ticked.includes(c.id)}
              data-tick={c.id}
              onChange={() => near.toggle(c.id)}
            />
            {c.name}
          </label>
        ))}
      </fieldset>
      {near.ticked.includes("lidl") && (
        <p class="rz-leise rz-near-suche-info" data-lidl-flyer-note>
          {tr("nearNoteLidl")}
        </p>
      )}
      {rewe && p.placeSet && !p.hasPostcode && (
        <p class="rz-hinweis rz-hinweis-warn" role="status" data-zip-missing>
          {tr("nearOwnZipMissing")}
        </p>
      )}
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
