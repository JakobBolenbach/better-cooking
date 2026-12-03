// Parts of the "Fetch prices" bar (src/ui/fetchPricesBar.tsx): the progress, the status and hint lines and the ⋯ menu.
import { useEffect, useState } from "preact/hooks";
import { shortDay, weekdayOf, type BarModel } from "../fetchBar";
import type { LargeSize, PricesApi, Step } from "../fetchProgress";
import { summarizeRun } from "../fetchStatus";
import { language, tr } from "../i18n";
import { Elapsed, LargeNotice, timed, type AskedSize } from "./fetchLarge";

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
export function useFetchState(api: PricesApi) {
  const [, tick] = useState(0);
  useEffect(() => api.subscribe(() => tick((n) => n + 1)), [api]);
  return api.state();
}

export function Progress({ api }: { api: PricesApi }) {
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

/** The first tap reads the small documents and the question then names the size the flyer states (a stub api without it names the approximate one). */
export function useAskLarge(api: PricesApi, model: BarModel) {
  const [asking, setAsking] = useState<{ force: boolean; size: AskedSize } | null>(null);
  const ask = (force: boolean) => {
    const store = model.large?.target;
    if (!store) return;
    const mb = model.large?.mb ?? 0;
    setAsking({ force, size: "loading" });
    const sized =
      api.largeSize?.(store) ?? Promise.resolve<LargeSize>({ kind: "size", mb, second: false, store, slug: "" });
    void sized.then((size) => setAsking((now) => (now?.size === "loading" ? { force, size } : now)));
  };
  return { asking, setAsking, ask };
}

/** The hints of the stores without a chain or without rows (the places where the bar is a hint only). */
export function IdleLines(p: { model: BarModel; onPlace?: () => void }) {
  const { model } = p;
  return (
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
}

/** The one line that says why the bar asks for a fetch (the first that applies). */
function reasonLine(model: BarModel, hint: boolean | undefined, lang: ReturnType<typeof language>): string {
  if (model.missing.length) return tr("fetchMissingFor", { stores: model.missing.join(", ") });
  if (model.damaged.length && hint) return tr("fetchDamagedFor", { stores: model.damaged.join(", ") });
  if (model.stale)
    return tr("fetchStale", {
      from: shortDay(model.stale.week.from, lang),
      until: shortDay(model.stale.week.until, lang),
      day: weekdayOf(model.stale.since, lang),
    });
  return model.staleNoWeek ? tr("fetchStaleNoWeek") : "";
}

/** The status lines above the buttons: why, paused stores, unlisted stores, hints, nothing to fetch, the last run. */
export function StatusLines(p: {
  api: PricesApi;
  model: BarModel;
  hint?: boolean;
  onPlace?: () => void;
  auto: boolean;
}) {
  const { model } = p;
  const lang = language();
  const line = reasonLine(model, p.hint, lang);
  const entries = p.api.state().entries;
  return (
    <>
      {line && <p class="rz-holen-zeile">{line}</p>}
      {p.auto && model.paused.length > 0 && (
        <p class="rz-holen-zeile rz-leise">
          {tr("fetchPausedFor", {
            stores: model.paused.map((s) => `${s.name} (${shortDay(s.until, lang)})`).join(", "),
          })}
        </p>
      )}
      {model.unlisted.length > 0 && (
        <p class="rz-holen-zeile">{tr("fetchUnlistedFor", { stores: model.unlisted.join(", ") })}</p>
      )}
      {(model.idle.length > 0 || model.idleRows.length > 0) && <IdleLines model={model} onPlace={p.onPlace} />}
      {model.fetchable === 0 && !model.large && <p class="rz-leise">{tr("fetchNoFetchable")}</p>}
      {entries && (
        <p class="rz-holen-ergebnis" role="status">
          {summarizeRun(entries, lang)}
        </p>
      )}
    </>
  );
}

/** The ⋯ menu: "Fetch again" (ignores freshness) and the way back to the reference question. */
export function MoreMenu(p: { locked?: boolean; again: () => void; back?: () => void }) {
  return (
    <details class="rz-holen-mehr">
      <summary class="rz-knopf rz-knopf-klein" aria-label={tr("fetchMore")} title={tr("fetchMore")}>
        ⋯
      </summary>
      <div class="rz-holen-menue">
        <button type="button" class="rz-knopf rz-knopf-klein" disabled={p.locked} onClick={p.again}>
          {tr("fetchAgain")}
        </button>
        <span class="rz-leise">{tr("fetchAgainHint")}</span>
        {p.back && (
          <button type="button" class="rz-knopf rz-knopf-klein" disabled={p.locked} onClick={p.back}>
            {tr("fetchReferenceAgain")}
          </button>
        )}
      </div>
    </details>
  );
}

/** The question before the flyer is read (names the size); "No" while the size loads cancels that request. */
export function LargeAsk(p: { api: PricesApi; model: BarModel; ask: ReturnType<typeof useAskLarge> }) {
  const { api, ask } = p;
  const large = p.model.large;
  if (!ask.asking || !large) return null;
  const { size, force } = ask.asking;
  return (
    <LargeNotice
      large={large}
      size={size}
      mobile={api.mobile === true}
      onYes={() => {
        ask.setAsking(null);
        if (size !== "loading" && size.kind === "size")
          void api.run({ large: size.store, ...(size.slug ? { flyer: size.slug } : {}), ...(force ? { force } : {}) });
      }}
      onNo={() => (size === "loading" && api.cancel(), ask.setAsking(null))}
    />
  );
}

/** The box that switches the automatic fetch on or off (only once the device confirmed the notice). */
export function AutoSwitch(p: { auto: boolean; onChange: (on: boolean) => void }) {
  return (
    <label class="rz-haken-zeile rz-holen-auto">
      <input type="checkbox" checked={p.auto} onChange={(e) => p.onChange((e.target as HTMLInputElement).checked)} />
      <span>
        {tr("fetchAutoSwitch")} <span class="rz-leise">{tr("fetchAutoSwitchHint")}</span>
      </span>
    </label>
  );
}

/** No store has a chain: only the hints of the stores that have none (or no rows), else the hint of the page. */
export function NoChain(p: { model: BarModel; hint?: boolean; onPlace?: () => void }) {
  const { model } = p;
  if (model.idle.length > 0 || model.idleRows.length > 0) return <IdleLines model={model} onPlace={p.onPlace} />;
  return p.hint ? <p class="rz-leise rz-holen-hinweis">{tr("fetchNoChain")}</p> : null;
}
