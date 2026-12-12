// The list "My AIs" on the page "Settings" of the view (ADR 0022 decision 3, plan step 3): one row per AI; a tap on a row
// chooses it for editing (the guided change "Change AI" and the AI fields below then show that AI), a star sets the
// default, the bin opens a visible question in its row and removes it after that, and "Add an AI" adds one (at most 5).
// The settings tab draws the same list from `AiListApi` in src/settingsAiList.ts. A button that disappears hands the focus
// on: after "Set as default" to the row of that AI, after "Remove" to "Add an AI"; Esc or "Cancel" on the question to its bin.
import { useEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import { removeAsk, type AiListApi, type AiRow } from "../settingsAiList";
import { Icon } from "./icons";

function Row(p: {
  r: AiRow;
  api: AiListApi;
  changed: () => void;
  confirming: boolean;
  /** "Add an AI" is allowed (fewer than the most), so a copy is too. */
  canAdd: boolean;
  onConfirm: (id: string) => void;
  onCancel: (id: string) => void;
  /** Where the focus goes once the change is drawn. */
  focusAfter: (target: string) => void;
}) {
  const { r, api } = p;
  const ask = removeAsk(r);
  // The button of the question is locked from its click until the answer, so a second click cannot remove twice.
  const [busy, setBusy] = useState(false);
  const sent = useRef(false);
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
      {r.sources.length > 0 && (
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
      {r.isDefault ? (
        // The default keeps the star's place, filled and not a button, so the buttons of every row line up (#592). The
        // name line says "Default" already, so the star is only drawn (not read out twice).
        <span class="rz-symbol rz-ki-stern-voll" aria-hidden="true" title={tr("aiListDefault")}>
          <Icon n="stern" />
        </span>
      ) : (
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
        data-ki-bin={r.id}
        aria-label={`${tr("aiListRemove")}: ${r.label}`}
        title={tr("aiListRemove")}
        aria-expanded={p.confirming}
        onClick={() => p.onConfirm(r.id)}
      >
        <Icon n="papierkorb" />
      </button>
      {p.confirming && (
        // The question stands in the row and takes the focus on opening: a screen reader reads the sentence first, and
        // Enter cannot remove anything by accident (the first Tab reaches "Remove", the second "Cancel").
        <div class="rz-ki-frage" role="group" tabIndex={-1} data-ki-ask={r.id} aria-labelledby={`rz-ki-frage-${r.id}`}>
          <p id={`rz-ki-frage-${r.id}`} class="rz-ki-frage-satz">
            {ask.text}
          </p>
          <div class="rz-ki-frage-knoepfe">
            <button
              type="button"
              class="rz-knopf rz-knopf-gefahr"
              disabled={busy}
              onClick={() => {
                if (sent.current) return;
                sent.current = true;
                setBusy(true);
                void Promise.resolve(api.remove(r.id)).then((ok) => {
                  // A refusal leaves the AI in the list: the focus goes back to its bin, which the redraw keeps.
                  p.focusAfter(ok === false ? `bin:${r.id}` : "add");
                  sent.current = false;
                  setBusy(false);
                  p.changed();
                });
              }}
            >
              {ask.confirm}
            </button>
            <button type="button" class="rz-knopf" onClick={() => p.onCancel(r.id)}>
              {tr("cancel")}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

/** The section "My AIs"; without the API (a store of a test) only its heading and text. */
export function AiList(p: {
  api?: AiListApi;
  onChanged: () => void;
  /** Gives the page the way Esc closes the open question (the view's Esc handling runs before any listener of an element). */
  registerAsk?: (close: (() => void) | null) => void;
}) {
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
      : target.startsWith("bin:")
        ? root.current.querySelector<HTMLElement>(`[data-ki-bin="${target.slice(4)}"]`)
        : target.startsWith("ask:")
          ? root.current.querySelector<HTMLElement>(`[data-ki-ask="${target.slice(4)}"]`)
          : root.current.querySelector<HTMLElement>("[data-ki-add]");
    (el ?? root.current.querySelector<HTMLElement>("#rz-ki-titel"))?.focus();
  });
  useEffect(() => {
    if (!confirm) return;
    p.registerAsk?.(() => {
      focus.current = `bin:${confirm}`;
      setConfirm(null);
    });
    return () => p.registerAsk?.(null);
  }, [confirm]);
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
              onConfirm={(id) => {
                focus.current = `ask:${id}`;
                setConfirm(id);
              }}
              onCancel={(id) => {
                focus.current = `bin:${id}`;
                setConfirm(null);
              }}
              focusAfter={(t) => (focus.current = t)}
            />
          ))}
        </ul>
      )}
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
