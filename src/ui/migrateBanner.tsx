// The banner and the dialog of the switch to prices per chain (issue #327, ADR 0012 D15), on the page "Stores & prices" and on the shopping plan: a
// banner while a section of the beta or a note per store waits, and an inline panel that lists what changes before the tap that does it. The plan is
// read from the vault when the notes change (`api.plan`), nothing is written before "Switch now". Part of the UI from src/ui/subPages.tsx (Preact).
import { useEffect, useRef, useState } from "preact/hooks";
import { language, tr } from "../i18n";
import { migrateSections } from "../migrateView";
import type { MigrationPlan } from "../migratePlan";
import type { MigrateApi, MigrationResult } from "../migrateService";

/** The summary line of a run, and the lines that say what is left or failed. */
function Result(p: { r: MigrationResult }) {
  const { r } = p;
  return (
    <section class="rz-holen rz-umstellen" role="status">
      <p class="rz-holen-zeile">
        {tr("migrateDone", { stops: r.stops, merged: r.merged.length, trashed: r.trashed.length })}
      </p>
      {r.left.length > 0 && <p>{tr("migrateDoneLeft", { paths: r.left.join(", ") })}</p>}
      {r.failed.length > 0 && <p>{tr("migrateDoneFailed", { chains: r.failed.join(", ") })}</p>}
      {r.storesFailed && <p>{tr("migrateDoneStores")}</p>}
      {r.storesWaiting && (
        <p>
          {r.waitingChains.length
            ? tr("migrateDoneWaitingFor", { chains: r.waitingChains.join(", ") })
            : tr("migrateDoneWaiting")}
        </p>
      )}
      {r.changed && <p>{tr("migrateChanged")}</p>}
    </section>
  );
}

function Dialog(p: { plan: MigrationPlan; running: boolean; onGo: () => void; onCancel: () => void }) {
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => go.current?.focus({ preventScroll: true }), []);
  const sections = migrateSections(p.plan, language());
  return (
    <section class="rz-holen rz-holen-frage rz-umstellen" role="group" aria-labelledby="rz-um-titel">
      <h2 id="rz-um-titel" class="rz-setup-unter">
        {tr("migrateTitle")}
      </h2>
      <p>{tr("migrateIntro")}</p>
      {sections.map((s) => (
        <div key={s.head} class="rz-um-teil">
          <p class="rz-holen-kopf">{s.head}</p>
          <ul class="rz-um-liste">
            {s.lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </div>
      ))}
      <div class="rz-holen-knoepfe">
        <button type="button" class="rz-knopf rz-knopf-haupt" ref={go} disabled={p.running} onClick={p.onGo}>
          {p.running ? tr("migrateRunning") : tr("migrateGo")}
        </button>
        <button type="button" class="rz-knopf" disabled={p.running} onClick={p.onCancel}>
          {tr("migrateCancel")}
        </button>
      </div>
    </section>
  );
}

/** A short digest of the texts the plan depends on: any change of a text changes it, not only its length. */
function digest(texts: readonly string[]): string {
  let h = 5381;
  for (const t of texts) {
    for (let i = 0; i < t.length; i++) h = (Math.imul(h, 33) ^ t.charCodeAt(i)) | 0;
    h = (Math.imul(h, 33) ^ 0x2f) | 0;
  }
  return `${texts.length}:${h}`;
}

export function MigrateBanner(p: {
  api: MigrateApi;
  /** The texts the plan depends on: when one changes the plan is read again. */
  stores: string;
  catalogs?: Record<string, string>;
}) {
  const [plan, setPlan] = useState<MigrationPlan | null>(null);
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<MigrationResult | null>(null);
  const [failed, setFailed] = useState(false);
  // The plan is read again when a text changes and after every run (a run may report `changed`: the notes were not what the plan showed).
  const [round, setRound] = useState(0);
  const key = digest([
    p.stores,
    ...Object.keys(p.catalogs ?? {})
      .sort()
      .flatMap((k) => [k, (p.catalogs ?? {})[k]]),
  ]);
  useEffect(() => {
    let alive = true;
    p.api
      .plan()
      .then((x) => alive && (setPlan(x), setFailed(false)))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [p.api, key, round]);
  const run = (basis?: string) => {
    setRunning(true);
    void p.api
      .run(basis)
      .then((r) => (setResult(r), setRound((n) => n + 1)))
      .catch(() => setFailed(true))
      .finally(() => {
        setRunning(false);
        setOpen(false);
      });
  };
  if (open && plan && !plan.empty)
    return <Dialog plan={plan} running={running} onGo={() => run(plan.basis)} onCancel={() => setOpen(false)} />;
  const pending = plan && !plan.empty;
  return (
    <>
      {result && <Result r={result} />}
      {pending && (
        <section class="rz-holen rz-holen-alt rz-umstellen" aria-label={tr("migrateButton")}>
          <p class="rz-holen-zeile">{tr("migrateBanner")}</p>
          <div class="rz-holen-knoepfe">
            <button type="button" class="rz-knopf rz-knopf-haupt" onClick={() => setOpen(true)}>
              {tr("migrateButton")}
            </button>
          </div>
        </section>
      )}
      {!pending && plan && plan.retry.length > 0 && (
        <p class="rz-leise rz-holen-hinweis">
          {tr("migrateRetryHint", { n: plan.retry.length })}{" "}
          <button type="button" class="rz-knopf" disabled={running} onClick={() => run(plan.basis)}>
            {tr("migrateRetryButton")}
          </button>
        </p>
      )}
      {failed && !pending && <p class="rz-leise rz-holen-hinweis">{tr("migratePlanFailed")}</p>}
    </>
  );
}
