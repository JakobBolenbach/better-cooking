// The "Fetch prices" bar (issue #238, ADR 0012 "When"), on the page "Shopping plan" and the page "Stores & prices": the button, the progress
// per store with a cancel, the summary of the last run, the banner for offers of a past week, "Fetch again" (which ignores freshness) and the
// one-time notice per device that says which hosts are asked, how much is read and what is sent. A run starts only from a tap here. The notice
// is an inline panel (no dialog layer), the menu a native `details`. Part of the UI from src/ui/subPages.tsx (Preact).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { decide, noticeKind, type Outcome } from "../fetchAnswer";
import { barModel, needsFetch, shortDay, weekdayOf } from "../fetchBar";
import type { LargeSize, PricesApi, Step } from "../fetchProgress";
import { summarizeRun } from "../fetchStatus";
import { language, tr } from "../i18n";
import { todayIso } from "../parse";
import { Elapsed, LargeLine, LargeNotice, timed, type AskedSize } from "./fetchLarge";

const STEP = {
  waiting: "fetchStepWaiting",
  offers: "fetchStepOffers",
  flyer: "fetchStepFlyer",
  late: "fetchStepLate",
  reading: "fetchStepReading",
  regular: "fetchStepRegular",
  done: "fetchStepDone",
} as const satisfies Record<Step, string>;

/** The state of the fetcher, drawn again after every change. */
function useFetchState(api: PricesApi) {
  const [, tick] = useState(0);
  useEffect(() => api.subscribe(() => tick((n) => n + 1)), [api]);
  return api.state();
}

function Progress({ api }: { api: PricesApi }) {
  const state = api.state();
  return (
    <section class="rz-holen" aria-label={tr("fetchRunning")}>
      <p class="rz-holen-kopf" role="status">
        {tr("fetchRunning")}
      </p>
      <ul class="rz-holen-liste">
        {state.stores.map((s) => (
          <li key={s.id} data-step={s.step}>
            <span>{s.name}</span>
            <span class="rz-leise">
              {tr(STEP[s.step])}
              {timed(s) && <Elapsed since={s.since} />}
            </span>
          </li>
        ))}
      </ul>
      <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => api.cancel()}>
        {tr("fetchCancel")}
      </button>
    </section>
  );
}

/** The notice of the first tap: hosts, what is sent, how much is read. */
function Notice(p: {
  api: PricesApi;
  stores: string;
  /** The texts of the chains' notes (as the bar counts the chains by them). */
  catalogs?: Record<string, string>;
  /** The device confirmed the notice before: only the new host (reference prices) is asked. */
  onlyReference?: boolean;
  /** Opened from the way back in the menu, not by a fetch: the buttons only answer, they never start a fetch. */
  back?: boolean;
  onYes: (auto: boolean, reference?: boolean) => void;
  onNo: () => void;
}) {
  const yes = useRef<HTMLButtonElement>(null);
  // Ticked from the start once the user confirms (ADR 0012 "When"), unless the user already chose on this device (an Off in the settings
  // stays Off); the box is the user's to untick.
  const [auto, setAuto] = useState(p.api.autoStored() ?? true);
  useEffect(() => yes.current?.focus({ preventScroll: true }), []);
  // The separate box for reference prices (ADR 0012 D9) starts unticked: it is a host the user never chose.
  const [ref, setRef] = useState(false);
  const chains = p.api.chainsInUse(p.stores, p.catalogs);
  const refChain = chains.some((c) => c.reference);
  // The way back has no box: its main button is the consent itself (and says so).
  const refBox = refChain && (
    <>
      <p data-reference-notice>{tr(p.back ? "fetchConfirmReferenceBack" : "fetchConfirmReference")}</p>
      {!p.back && (
        <label class="rz-haken-zeile rz-holen-auto" data-reference-box>
          <input type="checkbox" checked={ref} onChange={(e) => setRef((e.target as HTMLInputElement).checked)} />
          {tr("fetchReferenceBox")}
        </label>
      )}
    </>
  );
  if (p.onlyReference)
    return (
      <section class="rz-holen rz-holen-frage" role="group" aria-labelledby="rz-holen-titel">
        <h2 id="rz-holen-titel" class="rz-setup-unter">
          {tr("fetchReferenceTitle")}
        </h2>
        {refBox}
        <div class="rz-holen-knoepfe">
          <button
            type="button"
            class="rz-knopf rz-knopf-haupt"
            ref={yes}
            onClick={() => p.onYes(auto, refChain && !p.back ? ref : undefined)}
          >
            {tr(p.back ? "fetchReferenceAllow" : "fetchConfirmYes")}
          </button>
          <button type="button" class="rz-knopf" onClick={p.onNo}>
            {tr(p.back ? "fetchReferenceCancel" : "fetchReferenceNo")}
          </button>
        </div>
      </section>
    );
  return (
    <section class="rz-holen rz-holen-frage" role="group" aria-labelledby="rz-holen-titel">
      <h2 id="rz-holen-titel" class="rz-setup-unter">
        {tr("fetchConfirmTitle")}
      </h2>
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
      {refBox}
      <p>{tr("fetchConfirmSize")}</p>
      <label class="rz-haken-zeile rz-holen-auto">
        <input type="checkbox" checked={auto} onChange={(e) => setAuto((e.target as HTMLInputElement).checked)} />
        {tr("fetchAutoBox")}
      </label>
      <p class="rz-leise">{tr("fetchAutoWhat")}</p>
      <p class="rz-leise">{tr("fetchAutoSize")}</p>
      <div class="rz-holen-knoepfe">
        <button
          type="button"
          class="rz-knopf rz-knopf-haupt"
          ref={yes}
          onClick={() => p.onYes(auto, refChain && !p.back ? ref : undefined)}
        >
          {tr("fetchConfirmYes")}
        </button>
        <button type="button" class="rz-knopf" onClick={p.onNo}>
          {tr("fetchConfirmNo")}
        </button>
      </div>
    </section>
  );
}

export function FetchPricesBar(p: {
  api: PricesApi;
  /** Text of the Stores note and the prices notes per store id. */
  stores: string;
  catalogs?: Record<string, string>;
  /** Say so when no store has a chain yet (the page "Stores & prices"). */
  hint?: boolean;
  /** Takes the user to the place block of the page: the button of the hint "Enter your place" (not shown without it). */
  onPlace?: () => void;
  /** The store search is on: the buttons are off (only one of the two sends requests at a time). */
  locked?: boolean;
}) {
  const { api } = p;
  const state = useFetchState(api);
  const today = todayIso();
  const body = api.largeBody?.() ?? true;
  const model = useMemo(
    () => barModel(p.stores, p.catalogs ?? {}, today, body, api.searches?.(p.stores)),
    [p.stores, p.catalogs, today, body, api],
  );
  const [asking, setAsking] = useState<{ force: boolean; back?: boolean } | null>(null);
  const [askingLarge, setAskingLarge] = useState<{ force: boolean; size: AskedSize } | null>(null);
  // The first tap reads the small documents and the question then names the size the flyer states (a stub api without it names the approximate one).
  const askLarge = (force: boolean) => {
    const store = model.large?.target;
    if (!store) return;
    const mb = model.large?.mb ?? 0;
    setAskingLarge({ force, size: "loading" });
    const sized =
      api.largeSize?.(store) ?? Promise.resolve<LargeSize>({ kind: "size", mb, second: false, store, slug: "" });
    void sized.then((size) => setAskingLarge((now) => (now?.size === "loading" ? { force, size } : now)));
  };
  const lang = language();
  const start = (force: boolean) => {
    setAsking(null);
    void api.run({ force });
  };
  // Read from the device each time (the notice may have just switched it on); a change draws the bar again.
  const [, again] = useState(0);
  const auto = api.autoOn();
  const setAuto = (on: boolean) => {
    api.setAuto(on);
    again((n) => n + 1);
  };
  const kind = noticeKind(api.confirmed(), asking?.back === true);
  const apply = (o: Outcome, force: boolean) => {
    if (o.confirm) api.confirm(o.confirm.auto, o.confirm.reference);
    if (o.reference !== undefined) api.confirmReference?.(o.reference);
    if (o.run) start(force);
    else setAsking(null);
  };
  const tap = (force: boolean) =>
    api.confirmed() && !api.referenceAsk?.(p.stores, p.catalogs) ? start(force) : setAsking({ force });
  if (state.running) return <Progress api={api} />;
  const idle = (model.idle.length > 0 || model.idleRows.length > 0) && (
    <>
      {model.idle.length > 0 && (
        <p class="rz-leise rz-holen-hinweis">
          {tr("fetchIdleFor", { stores: model.idle.join(", ") })}{" "}
          {p.onPlace && (
            <button type="button" class="rz-knopf" onClick={p.onPlace}>
              {tr("fetchIdlePlace")}
            </button>
          )}
        </p>
      )}
      {model.idleRows.length > 0 && (
        <p class="rz-leise rz-holen-hinweis">{tr("fetchIdleRows", { stores: model.idleRows.join(", ") })}</p>
      )}
    </>
  );
  if (model.withChain === 0)
    return idle || (p.hint ? <p class="rz-leise rz-holen-hinweis">{tr("fetchNoChain")}</p> : null);
  if (askingLarge && model.large)
    return (
      <LargeNotice
        large={model.large}
        size={askingLarge.size}
        mobile={api.mobile === true}
        onYes={() => {
          const { size, force } = askingLarge;
          setAskingLarge(null);
          if (size !== "loading" && size.kind === "size")
            void api.run({ large: size.store, ...(force ? { force } : {}) });
        }}
        onNo={() => (askingLarge.size === "loading" && api.cancel(), setAskingLarge(null))}
      />
    );
  if (asking)
    return (
      <Notice
        api={api}
        stores={p.stores}
        catalogs={p.catalogs}
        onlyReference={kind !== "first"}
        back={kind === "back"}
        onYes={(auto, reference) => apply(decide(kind, { yes: true, auto, reference }), asking.force)}
        // On the second notice "No" declines only the reference prices (remembered on this device) and the fetch the user asked for still runs;
        // from the way back a No (Cancel) just closes the notice (src/fetchAnswer.ts).
        onNo={() => apply(decide(kind, { yes: false }), asking.force)}
      />
    );
  const need = needsFetch(model);
  const line = model.missing.length
    ? tr("fetchMissingFor", { stores: model.missing.join(", ") })
    : model.damaged.length && p.hint
      ? tr("fetchDamagedFor", { stores: model.damaged.join(", ") })
      : model.stale
        ? tr("fetchStale", {
            from: shortDay(model.stale.week.from, lang),
            until: shortDay(model.stale.week.until, lang),
            day: weekdayOf(model.stale.since, lang),
          })
        : model.staleNoWeek
          ? tr("fetchStaleNoWeek")
          : "";
  return (
    <section class={`rz-holen${need ? " rz-holen-alt" : ""}`} aria-label={tr("fetchButton")}>
      {line && <p class="rz-holen-zeile">{line}</p>}
      {auto && model.paused.length > 0 && (
        <p class="rz-holen-zeile rz-leise">
          {tr("fetchPausedFor", {
            stores: model.paused.map((s) => `${s.name} (${shortDay(s.until, lang)})`).join(", "),
          })}
        </p>
      )}
      {model.unlisted.length > 0 && (
        <p class="rz-holen-zeile">{tr("fetchUnlistedFor", { stores: model.unlisted.join(", ") })}</p>
      )}
      {idle}
      {model.fetchable === 0 && !model.large && <p class="rz-leise">{tr("fetchNoFetchable")}</p>}
      {state.entries && (
        <p class="rz-holen-ergebnis" role="status">
          {summarizeRun(state.entries, lang)}
        </p>
      )}
      {model.fetchable > 0 && api.confirmed() && (
        <label class="rz-haken-zeile rz-holen-auto">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto((e.target as HTMLInputElement).checked)} />
          <span>
            {tr("fetchAutoSwitch")} <span class="rz-leise">{tr("fetchAutoSwitchHint")}</span>
          </span>
        </label>
      )}
      {model.fetchable > 0 && (
        <div class="rz-holen-knoepfe">
          <button
            type="button"
            class={`rz-knopf${need ? " rz-knopf-haupt" : ""}`}
            disabled={p.locked}
            onClick={() => tap(false)}
          >
            {tr("fetchButton")}
          </button>
          <details class="rz-holen-mehr">
            <summary class="rz-knopf rz-knopf-klein" aria-label={tr("fetchMore")} title={tr("fetchMore")}>
              ⋯
            </summary>
            <div class="rz-holen-menue">
              <button type="button" class="rz-knopf rz-knopf-klein" disabled={p.locked} onClick={() => tap(true)}>
                {tr("fetchAgain")}
              </button>
              <span class="rz-leise">{tr("fetchAgainHint")}</span>
              {api.referenceDeclined?.(p.stores, p.catalogs) && (
                <button
                  type="button"
                  class="rz-knopf rz-knopf-klein"
                  disabled={p.locked}
                  onClick={() => setAsking({ force: false, back: true })}
                >
                  {tr("fetchReferenceAgain")}
                </button>
              )}
            </div>
          </details>
        </div>
      )}
      {model.large && <LargeLine large={model.large} disabled={p.locked} onTap={askLarge} />}
    </section>
  );
}
