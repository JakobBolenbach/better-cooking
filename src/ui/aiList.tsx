// The list "My AIs" on the page "Settings" of the view (ADR 0022 decision 3, plan step 3): one row per AI; a tap on a row
// chooses it for editing (the guided change "Change AI" and the AI fields below then show that AI), a star sets the
// default, the bin removes it after a confirmation, and "Add an AI" adds one (at most 5). The settings tab draws the same
// list from `AiListApi` in src/settingsAiList.ts. A button that disappears hands the focus on: after "Set as default" to the
// row of that AI, after "Remove" to "Add an AI".
import { useEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import type { AiListApi, AiRow } from "../settingsAiList";
import { Icon } from "./icons";

function Row(p: {
  r: AiRow;
  api: AiListApi;
  changed: () => void;
  confirming: boolean;
  /** "Add an AI" is allowed (fewer than the most), so a copy is too. */
  canAdd: boolean;
  onConfirm: (id: string) => void;
  /** Where the focus goes once the change is drawn. */
  focusAfter: (target: string) => void;
}) {
  const { r, api } = p;
  // `false` is a refusal (the secret storage); the focus only moves on when the change was made.
  const run = (f: () => unknown, after?: string) =>
    void Promise.resolve(f()).then((ok) => {
      if (after && ok !== false) p.focusAfter(after);
      p.changed();
    });
  return (
    <li class="rz-ki-zeile">
      <button
        type="button"
        class={`rz-nav-zeile${r.editing ? " aktiv" : ""}`}
        aria-pressed={r.editing}
        data-ki={r.id}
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
            <button
              key={s.id}
              type="button"
              class="rz-knopf rz-knopf-klein"
              onClick={() => run(() => api.copyKey(s.id, r.id))}
            >
              {tr("aiListUseKey", { name: s.label })}
            </button>
          ))}
        </span>
      )}
      {p.canAdd && (
        <button
          type="button"
          class="rz-symbol"
          aria-label={`${tr("aiListDuplicate")}: ${r.label}`}
          title={tr("aiListDuplicate")}
          onClick={() =>
            void Promise.resolve(api.duplicate(r.id)).then((id) => {
              if (id) p.focusAfter(`row:${id}`);
              p.changed();
            })
          }
        >
          <Icon n="kopie" />
        </button>
      )}
      {!r.isDefault && (
        <button
          type="button"
          class="rz-symbol"
          aria-label={`${tr("aiListMakeDefault")}: ${r.label}`}
          title={tr("aiListMakeDefault")}
          onClick={() => run(() => api.setDefault(r.id), `row:${r.id}`)}
        >
          <Icon n="stern" />
        </button>
      )}
      <button
        type="button"
        class={`rz-symbol${p.confirming ? " rz-ki-loeschen" : ""}`}
        aria-label={p.confirming ? tr("aiListRemoveConfirm", { name: r.label }) : `${tr("aiListRemove")}: ${r.label}`}
        title={p.confirming ? tr("aiListRemoveConfirm", { name: r.label }) : tr("aiListRemove")}
        onClick={() => (p.confirming ? run(() => api.remove(r.id), "add") : p.onConfirm(r.id))}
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
  const root = useRef<HTMLElement>(null);
  const focus = useRef<string | null>(null);
  useEffect(() => {
    const target = focus.current;
    focus.current = null;
    if (!target || !root.current) return;
    const el = target.startsWith("row:")
      ? root.current.querySelector<HTMLElement>(`[data-ki="${target.slice(4)}"]`)
      : root.current.querySelector<HTMLElement>("[data-ki-add]");
    (el ?? root.current.querySelector<HTMLElement>("#rz-ki-titel"))?.focus();
  });
  const [, draw] = useState(0);
  const changed = () => {
    setConfirm(null);
    // Drawn again here too, so the focus below is set whoever redraws the page.
    draw((n) => n + 1);
    p.onChanged();
  };
  return (
    <section ref={root} id="rz-set-aiList" class="rz-ki-liste" aria-labelledby="rz-ki-titel">
      <h2 id="rz-ki-titel" class="rz-setup-unter" tabIndex={-1}>
        {tr("aiListName")}
      </h2>
      <p class="rz-ue-info">{tr("aiListDesc")}</p>
      {rows.length > 0 && (
        <ul class="rz-nav">
          {rows.map((r) => (
            <Row
              key={r.id}
              r={r}
              api={p.api!}
              changed={changed}
              confirming={confirm === r.id}
              canAdd={p.api!.canAdd()}
              onConfirm={setConfirm}
              focusAfter={(t) => (focus.current = t)}
            />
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
            data-ki-add=""
            aria-disabled={!p.api.canAdd()}
            onClick={() => p.api!.canAdd() && void p.api!.add().then(changed)}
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
