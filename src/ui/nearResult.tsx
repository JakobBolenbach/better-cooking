// The result of "Search stores nearby" under the block (issue #330, ADR 0012 D5): per chain found N, none in the radius, could not be searched
// completely, failed with its reason, Aldi Nord with the region reason, Aldi Süd best effort; the counts of the merge (added, removed, kept);
// and "Add chain anyway" (D5) where a chain found nothing or failed. Display only: the add goes through `onAdd`. Part of the UI from
// src/ui/nearBlock.tsx (Preact).
import { tr } from "../i18n";
import { canAddAnyway, hasChainRow, mergeLine, reportSays, type Say, type StopGroup } from "../nearView";
import type { ChainReport } from "../radiusSearch";
import type { RadiusResult } from "../radiusService";

const text = (s: Say): string => tr(s.key, s.vars);

function MergeCounts({ result }: { result: NonNullable<RadiusResult["merge"]> }) {
  const m = mergeLine(result.result);
  return (
    <div class="rz-near-summe" data-near-merge>
      <p>
        <strong>{tr("nearMerge", { added: m.added, removed: m.removed, kept: m.kept })}</strong>
      </p>
      {m.filled > 0 && <p class="rz-leise">{tr("nearMergeFilled", { n: m.filled })}</p>}
      {m.outside > 0 && <p class="rz-leise">{tr("nearMergeOutside", { n: m.outside })}</p>}
      {m.pruned > 0 && (
        <p class="rz-leise">{m.pruned === 1 ? tr("nearPrunedOne") : tr("nearPruned", { n: m.pruned })}</p>
      )}
      {m.failedPruned.length > 0 && (
        <p class="rz-leise">{tr("nearMergeFailedPruned", { chains: m.failedPruned.join(", ") })}</p>
      )}
      {m.failed.length > 0 && <p class="rz-leise">{tr("nearMergeFailed", { chains: m.failed.join(", ") })}</p>}
    </div>
  );
}

function Report(p: { r: ChainReport; groups: readonly StopGroup[]; busy: boolean; onAdd: (id: string) => void }) {
  const { r } = p;
  const says = reportSays(r);
  const added = hasChainRow(p.groups, r.id);
  return (
    <li class="rz-near-bericht" data-chain={r.id} data-status={r.status}>
      <div class="rz-near-bericht-kopf">
        <strong>{r.name}</strong>
        <span>{text(says.headline)}</span>
      </div>
      {says.notes.map((n) => (
        <p key={n.key} class="rz-leise">
          {text(n)}
        </p>
      ))}
      {canAddAnyway(r) &&
        (added ? (
          <p class="rz-leise">{tr("nearAddedAnyway")}</p>
        ) : (
          <button
            type="button"
            class="rz-knopf rz-knopf-klein"
            aria-disabled={p.busy}
            aria-label={tr("nearAddAnywayLabel", { chain: r.name })}
            data-add-anyway={r.id}
            onClick={() => p.onAdd(r.id)}
          >
            {tr("nearAddAnyway")}
          </button>
        ))}
    </li>
  );
}

export function NearResult(p: {
  result: RadiusResult;
  groups: readonly StopGroup[];
  busy: boolean;
  onAdd: (chainId: string) => void;
}) {
  const reports = p.result.reports.filter((r) => r.status !== "notSearchable");
  if (!reports.length && !p.result.merge) return null;
  return (
    <section class="rz-near-ergebnis" aria-label={tr("nearResultTitle")} data-near-result>
      <h3 class="rz-near-unter">{tr("nearResultTitle")}</h3>
      <ul class="rz-near-berichte">
        {reports.map((r) => (
          <Report key={r.id} r={r} groups={p.groups} busy={p.busy} onAdd={p.onAdd} />
        ))}
      </ul>
      {p.result.merge && <MergeCounts result={p.result.merge} />}
    </section>
  );
}
