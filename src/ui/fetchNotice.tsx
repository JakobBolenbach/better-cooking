// The notices of "Fetch prices" (ADR 0012 "When", D9): the first one (hosts, what is sent, size, boxes), the second (reference host alone)
// and the way back (opened from the menu, no box). What an answer saves and starts is decided in src/fetchAnswer.ts, not here.
import { useEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { decide, noticeKind, type NoticeKind, type Outcome } from "../fetchAnswer";
import type { PricesApi } from "../fetchProgress";
import { HOST as EDEKA_HOST } from "../chains/edekaData";
import { HOST as REWE_HOST } from "../chains/reweData";
import { tr } from "../i18n";

const LABELS = {
  first: { yes: "fetchConfirmYes", no: "fetchConfirmNo" },
  second: { yes: "fetchConfirmYes", no: "fetchReferenceNo" },
  back: { yes: "fetchReferenceAllow", no: "fetchReferenceCancel" },
} as const satisfies Record<NoticeKind, { yes: string; no: string }>;

function Check(p: {
  checked: boolean;
  onChange: (on: boolean) => void;
  reference?: boolean;
  children: ComponentChildren;
}) {
  return (
    <label class="rz-haken-zeile rz-holen-auto" data-reference-box={p.reference ? "" : undefined}>
      <input type="checkbox" checked={p.checked} onChange={(e) => p.onChange((e.target as HTMLInputElement).checked)} />
      {p.children}
    </label>
  );
}

/** The two buttons of every notice (the main one has the focus). */
function Buttons(p: { kind: NoticeKind; onYes: () => void; onNo: () => void }) {
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => yes.current?.focus({ preventScroll: true }), []);
  return (
    <div class="rz-holen-knoepfe">
      <button type="button" class="rz-knopf rz-knopf-haupt" ref={yes} onClick={p.onYes}>
        {tr(LABELS[p.kind].yes)}
      </button>
      <button type="button" class="rz-knopf" onClick={p.onNo}>
        {tr(LABELS[p.kind].no)}
      </button>
    </div>
  );
}

/** The hosts of the chains in use and what is sent: the body of the first notice above the boxes. */
function Hosts({ chains }: { chains: ReturnType<PricesApi["chainsInUse"]> }) {
  return (
    <>
      <p>{tr("fetchConfirmIntro")}</p>
      <p class="rz-holen-kopf">{tr("fetchConfirmHosts")}</p>
      <ul class="rz-holen-liste">
        {chains.map((c) => (
          <li key={c.name}>
            <span>{c.name}</span>
            <span class="rz-leise">{c.hosts.join(", ")}</span>
          </li>
        ))}
      </ul>
      <p>{tr("fetchConfirmSent")}</p>
      {chains.some((c) => c.hosts.includes(EDEKA_HOST)) && (
        <p class="rz-hinweis" data-edeka-info>
          {tr("edekaNoticeInfo")}
        </p>
      )}
      {chains.some((c) => c.hosts.includes(REWE_HOST)) && (
        <p class="rz-hinweis" data-rewe-info>
          {tr("reweNoticeInfo")}
        </p>
      )}
    </>
  );
}

/** The notice of the first tap, the second notice (reference host alone) and the way back. */
export function Notice(p: {
  api: PricesApi;
  stores: string;
  /** The texts of the chains' notes (as the bar counts the chains by them). */
  catalogs?: Record<string, string>;
  kind: NoticeKind;
  onYes: (auto: boolean, reference?: boolean) => void;
  onNo: () => void;
}) {
  const first = p.kind === "first";
  // Ticked from the start once the user confirms (ADR 0012 "When"), unless the user already chose on this device (an Off in the settings
  // stays Off); the box is the user's to untick.
  const [auto, setAuto] = useState(p.api.autoStored() ?? true);
  // The separate box for reference prices (ADR 0012 D9) starts unticked: it is a host the user never chose.
  const [ref, setRef] = useState(false);
  const chains = p.api.chainsInUse(p.stores, p.catalogs);
  const refChain = chains.some((c) => c.reference);
  // The way back has no box: its main button is the consent itself (and says so).
  const refBox = refChain && (
    <>
      <p data-reference-notice>{tr(p.kind === "back" ? "fetchConfirmReferenceBack" : "fetchConfirmReference")}</p>
      {p.kind !== "back" && (
        <Check checked={ref} onChange={setRef} reference>
          {tr("fetchReferenceBox")}
        </Check>
      )}
    </>
  );
  return (
    <section class="rz-holen rz-holen-frage" role="group" aria-labelledby="rz-holen-titel">
      <h2 id="rz-holen-titel" class="rz-setup-unter">
        {tr(first ? "fetchConfirmTitle" : "fetchReferenceTitle")}
      </h2>
      {first && <Hosts chains={chains} />}
      {refBox}
      {first && (
        <>
          <p>{tr("fetchConfirmSize")}</p>
          {chains.some((c) => c.large) && (
            <p data-lidl-size>
              {tr("fetchConfirmLidl")}{" "}
              {tr(p.api.mobile === true ? "fetchConfirmLidlMobile" : "fetchConfirmLidlDesktop")}
            </p>
          )}
          <Check checked={auto} onChange={setAuto}>
            {tr("fetchAutoBox")}
          </Check>
          <p class="rz-leise">{tr("fetchAutoWhat")}</p>
          <p class="rz-leise">{tr("fetchAutoSize")}</p>
        </>
      )}
      <Buttons
        kind={p.kind}
        onYes={() => p.onYes(auto, refChain && p.kind !== "back" ? ref : undefined)}
        onNo={p.onNo}
      />
    </section>
  );
}

/** Which notice is open (if any) and what a tap or an answer does: the consent decisions themselves are in src/fetchAnswer.ts. */
export function useNotice(
  api: PricesApi,
  stores: string,
  catalogs?: Record<string, string>,
  visited?: Record<string, string>,
) {
  const start = (force: boolean) => void api.run({ force, ...(visited ? { visited } : {}) });
  const [asking, setAsking] = useState<{ force: boolean; back?: boolean } | null>(null);
  // A device that confirmed a notice without the paragraph about the Lidl flyer is asked again once a Lidl store is in use (#676).
  const large = api.chainsInUse(stores, catalogs).some((c) => c.large);
  const confirmed = api.confirmed(large);
  const kind = noticeKind(confirmed, asking?.back === true);
  const apply = (o: Outcome) => {
    const force = asking?.force ?? false;
    if (o.confirm) api.confirm(o.confirm.auto, o.confirm.reference, large);
    if (o.reference !== undefined) api.confirmReference?.(o.reference);
    setAsking(null);
    if (o.run) start(force);
  };
  return {
    open: asking !== null,
    kind,
    // A tap runs at once when the device confirmed and no reference question is open; else the notice asks first.
    tap: (force: boolean) => (confirmed && !api.referenceAsk?.(stores, catalogs) ? start(force) : setAsking({ force })),
    back: () => setAsking({ force: false, back: true }),
    // On the second notice "No" declines only the reference prices (remembered on this device) and the fetch the user asked for still runs;
    // from the way back a No (Cancel) just closes the notice.
    yes: (auto: boolean, reference?: boolean) => apply(decide(kind, { yes: true, auto, reference })),
    no: () => apply(decide(kind, { yes: false })),
  };
}
