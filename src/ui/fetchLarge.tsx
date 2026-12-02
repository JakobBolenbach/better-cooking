// The Lidl flyer in the "Fetch prices" bar (issue #238, ADR 0012 "fetched prices"): a line and a button of their own that name the size, and an inline panel that
// asks before every download ("about 70 MB", nothing is stored, what is sent). The flyer is never part of "Fetch prices" and never fetched by itself
// (src/fetchLarge.ts). Also the seconds of a running download. Part of the UI from src/ui/fetchPricesBar.tsx (Preact).
import { useEffect, useRef, useState } from "preact/hooks";
import type { LargeModel } from "../fetchBar";
import type { LargeSize, StoreProgress } from "../fetchProgress";
import { tr, type Key } from "../i18n";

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

/** The line and the button below the normal buttons; on a phone or tablet only the reason why there is none (ADR 0012 D13: desktop only until the device test passed). */
export function LargeLine(p: {
  large: LargeModel;
  mobile?: boolean;
  disabled?: boolean;
  /** The tap of a button: a first read, or (`force`) a read anew of a flyer that was read and gave nothing usable. */
  onTap: (force: boolean) => void;
}) {
  if (p.mobile)
    return (
      <div class="rz-holen-gross">
        <p class="rz-leise">{tr("fetchLargeDesktop")}</p>
      </div>
    );
  const { large } = p;
  return (
    <div class="rz-holen-gross">
      <p class="rz-leise">{tr("fetchLargeLine")}</p>
      {/* Only one button: when this week's flyer was read already, the first one would ask for the size and download nothing. */}
      {large.due && (
        <button type="button" class="rz-knopf rz-knopf-haupt" disabled={p.disabled} onClick={() => p.onTap(false)}>
          {tr("fetchLargeButton")}
        </button>
      )}
      {!large.due && !large.again && !large.today && <p class="rz-leise">{tr("fetchLargeCurrent")}</p>}
      {large.today && <p class="rz-leise">{tr("fetchLargeToday")}</p>}
      {large.again && (
        <p class="rz-holen-knoepfe">
          <button type="button" class="rz-knopf rz-knopf-klein" disabled={p.disabled} onClick={() => p.onTap(true)}>
            {tr("fetchLargeAgain")}
          </button>
          <span class="rz-leise">{tr("fetchLargeAgainHint")}</span>
        </p>
      )}
    </div>
  );
}

/** The size the question is waiting for, or what the small documents said instead of one. */
export type AskedSize = "loading" | LargeSize;

const WHY: Record<Exclude<LargeSize["kind"], "size" | "spent" | "desktopOnly">, Key> = {
  none: "fetchLargeSizeNone",
  unsized: "fetchLargeSizeUnsized",
  tooLarge: "fetchLargeSizeTooLarge",
  unreadable: "fetchLargeSizeUnreadable",
  busy: "fetchLargeSizeBusy",
  error: "fetchLargeSizeError",
};
const SPENT: Record<Extract<LargeSize, { kind: "spent" }>["why"], Key> = {
  body: "fetchLargeSpentBody",
  refused: "fetchLargeSpentRefused",
  tooLarge: "fetchLargeSpentTooLarge",
  twice: "fetchLargeSpentTwice",
};

/** The question before the download: the size the flyer states, that nothing is stored, the hosts, what is sent. Before the size is known, or when there is none, no question. */
export function LargeNotice(p: { large: LargeModel; size: AskedSize; onYes: () => void; onNo: () => void }) {
  const yes = useRef<HTMLButtonElement>(null);
  const { size } = p;
  const asking = size !== "loading" && size.kind === "size";
  useEffect(() => yes.current?.focus({ preventScroll: true }), [asking]);
  const title = (
    <h2 id="rz-gross-titel" class="rz-setup-unter">
      {tr("fetchLargeTitle")}
    </h2>
  );
  if (size === "loading" || size.kind !== "size")
    return (
      <section class="rz-holen rz-holen-frage" role="group" aria-labelledby="rz-gross-titel">
        {title}
        <p>
          {size === "loading"
            ? tr("fetchLargeSizing")
            : size.kind === "spent"
              ? tr(SPENT[size.why], { name: p.large.names.join(", ") })
              : size.kind === "desktopOnly"
                ? tr("fetchLargeDesktop")
                : tr(WHY[size.kind])}
        </p>
        <div class="rz-holen-knoepfe">
          <button type="button" class="rz-knopf" onClick={p.onNo}>
            {size === "loading" ? tr("fetchConfirmNo") : tr("fetchLargeClose")}
          </button>
        </div>
      </section>
    );
  const mb = String(size.mb);
  return (
    <section class="rz-holen rz-holen-frage" role="group" aria-labelledby="rz-gross-titel">
      {title}
      <p>{tr("fetchLargeText", { mb })}</p>
      <p class="rz-holen-kopf">{tr("fetchConfirmHosts")}</p>
      <ul class="rz-holen-liste">
        <li>
          <span>{p.large.names.join(", ")}</span>
          <span class="rz-leise">{p.large.hosts.join(", ")}</span>
        </li>
      </ul>
      <p>{tr("fetchLargeSent")}</p>
      {size.second && <p>{tr("fetchLargeSecondTry")}</p>}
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
