// "Chains to search" under "Where do you shop?" (issue #330, owner decision 15.12.2026, #645): one tick per chain of the radius search, REWE and EDEKA among them, and the list of the
// chains that cannot be searched. A chain with a note on the user's own responsibility (EDEKA's terms forbid automated reading, REWE has not agreed) shows its note under its tick
// (a quiet line once ticked; the hint box with what is sent while the tick waits), and a tick on it waits for a confirmation before it holds (src/nearOwn.ts). REWE needs a postcode: while it is ticked and the place has none, a line says what helps.
// Part of the UI from src/ui/nearBlock.tsx (Preact).
import { useEffect, useRef } from "preact/hooks";
import { RADIUS_CHAINS } from "../chains";
import { tr } from "../i18n";
import { OWN_NOTES, OWN_SENT } from "../nearOwn";
import { whyKey } from "../nearView";
import { NOT_SEARCHABLE } from "../radiusSearch";
import type { Near } from "./useNear";

/**
 * The note of a chain with a note. While the tick waits (`asking`): the note and what the search sends to the chain's host, the one hint box of the screen, with the
 * confirmation; the confirm button has the focus. Once the chain is ticked: the note as one quiet line under the tick.
 */
function OwnNote(p: { id: string; asking: boolean; near: Near }) {
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!p.asking) return;
    yes.current?.scrollIntoView({ block: "center" });
    yes.current?.focus({ preventScroll: true });
  }, [p.asking]);
  const key = OWN_NOTES[p.id as keyof typeof OWN_NOTES]!;
  if (!p.asking)
    return (
      <p class="rz-leise rz-near-kette-info" data-own-note={p.id} data-own-info={p.id}>
        {tr(key)}
      </p>
    );
  return (
    <div class="rz-near-kette-info" data-own-note={p.id}>
      <div class="rz-hinweis" data-own-info={p.id}>
        <p>{tr(key)}</p>
        {OWN_SENT[p.id as keyof typeof OWN_SENT]!.map((k) => (
          <p key={k} data-own-sent={p.id}>
            {tr(k)}
          </p>
        ))}
      </div>
      <div class="rz-la-knoepfe">
        <button
          type="button"
          class="rz-knopf rz-knopf-haupt"
          data-own-yes={p.id}
          ref={yes}
          onClick={p.near.confirmPending}
        >
          {tr("nearOwnConfirmYes")}
        </button>
        <button type="button" class="rz-knopf" data-own-no={p.id} onClick={p.near.cancelPending}>
          {tr("nearCancel")}
        </button>
      </div>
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
        {RADIUS_CHAINS.flatMap((c) => {
          const note = c.id in OWN_NOTES && (near.ticked.includes(c.id) || near.pending === c.id);
          return [
            <label key={c.id} class="rz-haken-zeile rz-sp-wahl">
              <input
                type="checkbox"
                checked={near.ticked.includes(c.id)}
                data-tick={c.id}
                onChange={() => near.toggle(c.id)}
              />
              {c.name}
            </label>,
            ...(note ? [<OwnNote key={`${c.id}-note`} id={c.id} asking={near.pending === c.id} near={near} />] : []),
          ];
        })}
      </fieldset>
      {rewe && p.placeSet && !p.hasPostcode && near.pending === null && (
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
