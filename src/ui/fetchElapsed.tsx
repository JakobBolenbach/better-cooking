// The seconds of a running download in the "Fetch prices" bar (issue #238, ADR 0012 "fetched prices"): a download of the Lidl flyer cannot show bytes, so the bar
// counts the seconds. Part of the UI from src/ui/fetchProgressList.tsx (Preact).
import { useEffect, useState } from "preact/hooks";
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
