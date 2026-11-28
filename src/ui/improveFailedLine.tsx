// The line on the recipe page that says an improvement ended without a result (#171: not started, or nothing arrived), with "Retry" and a way to close it.
// It stays until a new run replaces the failed job or the user closes it. Part of the UI from src/ui/App.tsx (Preact).
import { useState } from "preact/hooks";
import { tr } from "../i18n";
import { processorName } from "../processor";
import type { RecipeView } from "../types";
import { Icon } from "./icons";

export function ImproveFailedLine(p: {
  failed: NonNullable<RecipeView["improveFailed"]>;
  onRetry: () => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const retry = async () => {
    setBusy(true);
    try {
      await p.onRetry();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="rz-hinweis rz-hinweis-warn rz-verbessert">
      <Icon n="warnung" large={16} />
      <span class="rz-verbessert-text">
        <span role="status">
          {p.failed.kind === "timedOut"
            ? tr("noImprovementArrived")
            : tr("improveFailedLine", { processor: processorName(p.failed.processor), why: p.failed.why })}
        </span>
        <span class="rz-auftrag-knoepfe">
          <button type="button" class="rz-knopf rz-knopf-klein" disabled={busy} onClick={() => void retry()}>
            <Icon n={busy ? "lader" : "nochmal"} large={14} className={busy ? "rz-dreht" : undefined} />
            {tr("retry")}
          </button>
          <button type="button" class="rz-knopf rz-knopf-klein" onClick={p.onClose}>
            <Icon n="x" large={14} />
            {tr("close")}
          </button>
        </span>
      </span>
    </div>
  );
}
