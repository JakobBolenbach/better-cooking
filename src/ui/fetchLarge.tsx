// The Lidl flyer in the "Fetch prices" bar (issue #238, ADR 0012 "fetched prices"): a line and a button of their own that name the size, and an inline panel that
// asks before every download ("about 70 MB", nothing is stored, what is sent). The flyer is never part of "Fetch prices" and never fetched by itself
// (src/fetchLarge.ts). Also the seconds of a running download. Part of the UI from src/ui/fetchPricesBar.tsx (Preact).
import { useEffect, useRef, useState } from "preact/hooks";
import type { LargeModel } from "../fetchBar";
import type { StoreProgress } from "../fetchProgress";
import { tr } from "../i18n";

/** The seconds since a step began, counted up while it is on (a download cannot show bytes). */
export function Elapsed({ since }: { since: number | undefined }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  if (since === undefined) return null;
  return <span class="rz-leise"> {tr("fetchSeconds", { n: Math.max(0, Math.floor((now - since) / 1000)) })}</span>;
}

/** The step's seconds are shown for the download and the reading of a flyer. */
export const timed = (s: StoreProgress): boolean => s.step === "flyer" || s.step === "late" || s.step === "reading";

/** The line and the button below the normal buttons. */
export function LargeLine(p: {
  large: LargeModel;
  disabled?: boolean;
  /** The tap of a button: a first read, or (`force`) a read anew of a flyer that was read before. */
  onTap: (force: boolean) => void;
}) {
  const mb = String(p.large.mb);
  return (
    <div class="rz-holen-gross">
      <p class="rz-leise">{tr("fetchLargeLine", { mb })}</p>
      {/* Offers of the current week are in the note already: the first button would only say "nothing new", so it is not shown. */}
      {p.large.due && (
        <button type="button" class="rz-knopf rz-knopf-haupt" disabled={p.disabled} onClick={() => p.onTap(false)}>
          {tr("fetchLargeButton", { mb })}
        </button>
      )}
      {!p.large.due && !p.large.again && <p class="rz-leise">{tr("fetchLargeCurrent")}</p>}
      {p.large.again && (
        <p class="rz-holen-knoepfe">
          <button type="button" class="rz-knopf rz-knopf-klein" disabled={p.disabled} onClick={() => p.onTap(true)}>
            {tr("fetchLargeAgain", { mb })}
          </button>
          <span class="rz-leise">{tr("fetchLargeAgainHint")}</span>
        </p>
      )}
    </div>
  );
}

/** The question before the download: the size, that nothing is stored, the hosts, what is sent. */
export function LargeNotice(p: {
  large: LargeModel;
  mobile?: boolean;
  /** A transfer of today ended without the file: this one is the second, the question says "up to 2 downloads". */
  repeat?: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => yes.current?.focus({ preventScroll: true }), []);
  const mb = String(p.large.mb);
  return (
    <section class="rz-holen rz-holen-frage" role="group" aria-labelledby="rz-gross-titel">
      <h2 id="rz-gross-titel" class="rz-setup-unter">
        {tr("fetchLargeTitle")}
      </h2>
      <p>{tr("fetchLargeText", { mb })}</p>
      <p class="rz-holen-kopf">{tr("fetchConfirmHosts")}</p>
      <ul class="rz-holen-liste">
        <li>
          <span>{p.large.names.join(", ")}</span>
          <span class="rz-leise">{p.large.hosts.join(", ")}</span>
        </li>
      </ul>
      <p>{tr("fetchLargeSent")}</p>
      {p.repeat && <p>{tr("fetchLargeSecondTry")}</p>}
      {p.mobile && <p>{tr("fetchLargeMobile")}</p>}
      <div class="rz-holen-knoepfe">
        <button type="button" class="rz-knopf rz-knopf-haupt" ref={yes} onClick={p.onYes}>
          {tr("fetchLargeYes")} ({mb} MB)
        </button>
        <button type="button" class="rz-knopf" onClick={p.onNo}>
          {tr("fetchConfirmNo")}
        </button>
      </div>
    </section>
  );
}
