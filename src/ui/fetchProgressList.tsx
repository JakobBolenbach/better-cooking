// The progress of a running "Fetch prices" (issue #393): one line per chain with its step, the requests done (of the total, where the chain knows it), the seconds
// the chain has run, and below the list the time left when it can be worked out (src/fetchCounts.ts). The numbers are tabular so that the lines do not jump.
// The polite live region says only how many chains are done, so a screen reader is not read every request. One shared tick per second draws the seconds.
import { useEffect, useState } from "preact/hooks";
import { chainSeconds, doneText, remainingSeconds, remainingText, requestsText } from "../fetchCounts";
import type { Step, StoreProgress } from "../fetchProgress";
import { language, tr } from "../i18n";
import { FETCH_GAP_MS } from "../hostPace";
import { Elapsed, timed } from "./fetchElapsed";

const STEP = {
  waiting: "fetchStepWaiting",
  offers: "fetchStepOffers",
  held: "fetchStepHeld",
  flyer: "fetchStepFlyer",
  late: "fetchStepLate",
  reading: "fetchStepReading",
  regular: "fetchStepRegular",
  done: "fetchStepDone",
} as const satisfies Record<Step, string>;

/** The step's words; the download of the flyer names the size the flyer states ("Lidl flyer (75 MB) …"). */
const stepText = (s: StoreProgress): string =>
  s.step === "flyer" && s.mb !== undefined ? tr("fetchStepFlyerSize", { mb: s.mb }) : tr(STEP[s.step]);

/** The time now in ms, drawn again every second while the component is shown. */
function useSecond(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

/**
 * The right side of a line: the step, then (not for the download of a flyer, which counts its own seconds) the requests and the seconds. The total is
 * shown only in the last planned part or when the chain is done; a chain cancelled in its offers then shows the offers' total ("12 von 26"), which
 * reads as the stop it is.
 */
function Detail({ s, now }: { s: StoreProgress; now: number }) {
  const lang = language();
  const parts = timed(s)
    ? []
    : [requestsText(s.requests, lang, s.later === false || s.step === "done"), secondsText(chainSeconds(s, now))];
  return (
    <span class="rz-leise rz-holen-zahlen">
      {[stepText(s), ...parts.filter(Boolean)].join(" · ")}
      {timed(s) && <Elapsed since={s.since} />}
    </span>
  );
}

const secondsText = (n: number | undefined): string => (n === undefined ? "" : tr("fetchSeconds", { n }));

export function ProgressList({ stores }: { stores: readonly StoreProgress[] }) {
  const now = useSecond();
  const lang = language();
  const left = remainingText(remainingSeconds(stores, FETCH_GAP_MS), lang);
  return (
    <>
      <p class="rz-holen-kopf" role="status" aria-live="polite">
        {tr("fetchRunning")} <span class="rz-sr">{doneText(stores, lang)}</span>
      </p>
      <ul class="rz-holen-liste">
        {stores.map((s) => (
          <li key={s.id} data-step={s.step}>
            <span>{s.name}</span>
            <Detail s={s} now={now} />
          </li>
        ))}
      </ul>
      {left && <p class="rz-leise rz-holen-rest">{left}</p>}
    </>
  );
}
