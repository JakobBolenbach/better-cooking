// The list "My AIs" on the page "Settings" of the view (ADR 0022 decision 3, plan step 3): one row per AI; a tap on a row
// chooses it for editing (the guided change "Change AI" and the AI fields below then show that AI), a star sets the
// default, the bin removes it after a confirmation, and "Add an AI" adds one (at most 5). The settings tab draws the same
// list from `AiListApi` in src/settingsAiList.ts.
import { useState } from "preact/hooks";
import { tr } from "../i18n";
import type { AiListApi, AiRow } from "../settingsAiList";
import { Icon } from "./icons";

function Row(p: {
  r: AiRow;
  api: AiListApi;
  changed: () => void;
  confirming: boolean;
  onConfirm: (id: string) => void;
}) {
  const { r, api } = p;
  const run = (f: () => unknown) => void Promise.resolve(f()).then(p.changed);
  return (
    <li class="rz-ki-zeile">
      <button
        type="button"
        class={`rz-nav-zeile${r.editing ? " aktiv" : ""}`}
        aria-pressed={r.editing}
        aria-describedby={`rz-ki-${r.id}`}
        onClick={() => run(() => api.edit(r.id))}
      >
        <Icon n="funken" />
        <span class="rz-setup-zeile-text">
          <span class="rz-nav-name">
            {r.label}
            {r.isDefault && <span class="rz-ki-standard"> · {tr("aiListDefault")}</span>}
          </span>
          <span id={`rz-ki-${r.id}`} class="rz-leise rz-setup-zeile-wert">
            {r.detail}
            {r.key && <span class={r.keyWarn ? "rz-ki-warn" : ""}> · {r.key}</span>}
          </span>
        </span>
      </button>
      {r.sources.length > 0 && r.key && (
        <span class="rz-ki-quellen">
          {r.sources.map((s) => (
            <button key={s.id} type="button" class="rz-knopf-klein" onClick={() => run(() => api.copyKey(s.id, r.id))}>
              {tr("aiListUseKey", { name: s.label })}
            </button>
          ))}
        </span>
      )}
      {!r.isDefault && (
        <button
          type="button"
          class="rz-symbol"
          aria-label={`${tr("aiListMakeDefault")}: ${r.label}`}
          title={tr("aiListMakeDefault")}
          onClick={() => run(() => api.setDefault(r.id))}
        >
          <Icon n="stern" />
        </button>
      )}
      <button
        type="button"
        class={`rz-symbol${p.confirming ? " rz-ki-loeschen" : ""}`}
        aria-label={p.confirming ? tr("aiListRemoveConfirm", { name: r.label }) : `${tr("aiListRemove")}: ${r.label}`}
        title={p.confirming ? tr("aiListRemoveConfirm", { name: r.label }) : tr("aiListRemove")}
        onClick={() => (p.confirming ? run(() => api.remove(r.id)) : p.onConfirm(r.id))}
      >
        <Icon n="papierkorb" />
      </button>
    </li>
  );
}

/** The section "My AIs"; without the API (a store of a test) only its heading and text. */
export function AiList(p: { api?: AiListApi; onChanged: () => void }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const rows = p.api?.rows() ?? [];
  const editing = rows.find((r) => r.editing);
  const changed = () => {
    setConfirm(null);
    p.onChanged();
  };
  return (
    <section id="rz-set-aiList" class="rz-ki-liste" aria-labelledby="rz-ki-titel">
      <h2 id="rz-ki-titel" class="rz-setup-unter">
        {tr("aiListName")}
      </h2>
      <p class="rz-ue-info">{tr("aiListDesc")}</p>
      {rows.length > 0 && (
        <ul class="rz-nav">
          {rows.map((r) => (
            <Row key={r.id} r={r} api={p.api!} changed={changed} confirming={confirm === r.id} onConfirm={setConfirm} />
          ))}
        </ul>
      )}
      <p class="rz-sr" role="status" aria-live="polite">
        {confirm ? tr("aiListRemoveConfirm", { name: rows.find((r) => r.id === confirm)?.label ?? "" }) : ""}
      </p>
      {p.api && (
        <div class="rz-ki-unten">
          <button
            type="button"
            class="rz-knopf"
            disabled={!p.api.canAdd()}
            onClick={() => void p.api!.add().then(changed)}
          >
            <Icon n="plus" large={16} />
            {tr("aiListAdd")}
          </button>
          {!p.api.canAdd() && <span class="rz-leise">{tr("aiListLimit")}</span>}
          {rows.length > 1 && editing && <span class="rz-leise">{tr("aiListEditing", { name: editing.label })}</span>}
        </div>
      )}
    </section>
  );
}
