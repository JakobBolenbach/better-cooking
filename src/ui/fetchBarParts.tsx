// Parts of the "Fetch prices" bar (src/ui/fetchPricesBar.tsx): the progress, the status and hint lines and the ⋯ menu.
import { useEffect, useState } from "preact/hooks";
import { shortDay, weekdayOf, type BarModel, type Paused } from "../fetchBar";
import type { PricesApi } from "../fetchProgress";
import { summarizeRun, type RunEntry } from "../fetchStatus";
import { language, tr } from "../i18n";
import { ProgressList } from "./fetchProgressList";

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
      <ProgressList stores={state.stores} />
      <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => api.cancel()}>
        {tr("fetchCancel")}
      </button>
    </section>
  );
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

/** The lines that say what is the matter, by chain name (#704): one per state that applies. */
function reasonLines(model: BarModel, lang: ReturnType<typeof language>): string[] {
  const names = (stores: readonly string[]): string => stores.join(", ");
  const lines: string[] = [];
  if (model.missing.length) lines.push(tr("fetchMissingFor", { stores: names(model.missing) }));
  // Every state that makes the box red has its line, also on a page that shows a store search (no hint, #704).
  if (model.damaged.length) lines.push(tr("fetchDamagedFor", { stores: names(model.damaged) }));
  if (model.lastWeek.length) lines.push(tr("fetchLastWeek", { stores: names(model.lastWeek) }));
  if (model.old.length) {
    const stores = model.old.map((o) => tr("fetchUntil", { name: o.name, day: shortDay(o.until, lang) }));
    lines.push(tr("fetchExpiredFor", { stores: names(stores) }));
  }
  if (model.noOffers.length) lines.push(tr("fetchNoOffersFor", { stores: names(model.noOffers) }));
  for (const from of [...new Set(model.pending.map((p) => p.from))].sort()) {
    const due = model.pending.filter((p) => p.from === from);
    // A week ahead the weekday would read as today's or the next one, so the date is written.
    const day = due[0].far ? shortDay(from, lang) : weekdayOf(from, lang);
    lines.push(tr("fetchPendingFor", { stores: names(due.map((p) => p.name)), day }));
  }
  if (model.early.length) lines.push(tr("fetchEarlyFor", { stores: names(model.early) }));
  return lines;
}

const PAUSED_PRICES = { offers: "fetchPausedOffers", regular: "fetchPausedRegular", none: "fetchPausedNone" } as const;

/** A paused chain in one line: what happened, which prices the plan uses, and (automatic fetch on) when it is asked again. */
function pausedLine(p: Paused, auto: boolean, lang: ReturnType<typeof language>): string {
  const what = tr(p.result === "blocked" ? "fetchPausedBlocked" : "fetchPausedChanged", { name: p.name });
  const when = p.byHand ? tr("fetchPausedNotAuto") : tr("fetchPausedUntil", { day: shortDay(p.until, lang) });
  return [what, tr(PAUSED_PRICES[p.prices]), ...(auto ? [when] : [])].join(" ");
}

/** The sentence that names the button to tap, with the chains in front when it does not help all the paused ones. */
function tapSentence(paused: readonly Paused[], auto: boolean): string[] {
  const helped = paused.filter((p) => p.tap);
  if (!helped.length) return [];
  const again = helped.some((p) => p.tap === "again");
  const tap = again
    ? tr("fetchPausedTapAgain", { button: tr("fetchAgain") })
    : tr("fetchPausedTapFetch", { button: tr("fetchButton") });
  const waits = auto && !helped.some((p) => p.byHand);
  const sentence = tr(waits ? "fetchPausedRetry" : "fetchPausedTry", { tap });
  return [helped.length < paused.length ? `${helped.map((p) => p.name).join(", ")}: ${sentence}` : sentence];
}

/**
 * What holds for all paused chains, said once: nothing to do (only while the automatic fetch of this device asks every one of them), and which
 * button tries by hand, where one helps.
 */
function pausedFoot(paused: readonly Paused[], auto: boolean): string {
  const nothing = auto && !paused.some((p) => p.byHand);
  const first = nothing ? [tr("fetchPausedNothing")] : auto ? [] : [tr("fetchPausedOff")];
  return [...first, ...tapSentence(paused, auto)].join(" ");
}

/** The quiet lines of the chains whose offers are over while their week is still current. */
const overLines = (model: BarModel, lang: ReturnType<typeof language>): string[] =>
  model.ended.map((e) =>
    tr("fetchOverFor", { stores: e.name, day: weekdayOf(e.until, lang), next: weekdayOf(e.next, lang) }),
  );

/** The last run, one paragraph per line; what the box says already (a paused chain, ended offers) is not said again. */
function Summary(p: { entries: RunEntry[]; lang: ReturnType<typeof language>; model: BarModel }) {
  const { model } = p;
  const lines = summarizeRun(p.entries, p.lang, {
    paused: new Set(model.paused.map((s) => s.name)),
    ended: new Set([...model.lastWeek, ...[...model.old, ...model.ended].map((o) => o.name)]),
  });
  if (!lines) return null;
  return (
    <div class="rz-holen-ergebnis" role="status">
      {lines.split("\n").map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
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
  const entries = p.api.state().entries;
  const foot = model.paused.length ? pausedFoot(model.paused, p.auto) : "";
  return (
    <>
      {reasonLines(model, lang).map((line) => (
        <p key={line} class="rz-holen-zeile">
          {line}
        </p>
      ))}
      {model.paused.map((s) => (
        <p key={s.name} class="rz-leise">
          {pausedLine(s, p.auto, lang)}
        </p>
      ))}
      {foot && <p class="rz-leise">{foot}</p>}
      {overLines(model, lang).map((line) => (
        <p key={line} class="rz-leise">
          {line}
        </p>
      ))}
      {model.unlisted.length > 0 && (
        <p class="rz-holen-zeile">{tr("fetchUnlistedFor", { stores: model.unlisted.join(", ") })}</p>
      )}
      {(model.idle.length > 0 || model.idleRows.length > 0) && <IdleLines model={model} onPlace={p.onPlace} />}
      {model.fetchable === 0 && <p class="rz-leise">{tr("fetchNoFetchable")}</p>}
      {entries && <Summary entries={entries} lang={lang} model={model} />}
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
