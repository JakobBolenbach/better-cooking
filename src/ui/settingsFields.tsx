// The fields of the page "Settings" (#250): one component per kind of setting, drawn from the same definitions the settings tab uses
// (src/settingsSpec.ts) and saved through the same `commitSetting`. A text is saved when the field is left, not on every key, so
// a phone keyboard is not interrupted; what the user typed stays until then, and a change from another device shows afterwards.
import { useState } from "preact/hooks";
import { tr } from "../i18n";
import { commitSetting, settingDesc, settingValue, type SettingSpec } from "../settingsSpec";
import type { SettingsStore } from "../settingsStore";

export interface FieldProps {
  spec: SettingSpec;
  store: SettingsStore;
  /** Something was written: the page draws again. */
  onSaved: () => void;
  /** The button "Run the setup again". */
  onSetup: () => void;
}

const value = (e: Event) => (e.target as HTMLInputElement).value;

/** The text field of a setting: what is typed (`draft`) until the field is left, then the saved value. */
function useDraft(shown: string) {
  const [draft, setDraft] = useState<string | null>(null);
  return { text: draft ?? shown, setDraft, clear: () => setDraft(null) };
}

function Desc(p: { id: string; text: string; hint?: string }) {
  return (
    <>
      {p.text && (
        <span id={`${p.id}-d`} class="rz-leise rz-setup-hinweis">
          {p.text}
        </span>
      )}
      <span id={`${p.id}-h`} class="rz-setup-warnung" role="status" aria-live="polite">
        {p.hint ?? ""}
      </span>
    </>
  );
}

const describedBy = (id: string, desc: string) => (desc ? `${id}-d ${id}-h` : `${id}-h`);

function Toggle(p: FieldProps & { spec: SettingSpec & { type: "toggle" } }) {
  const id = `rz-set-${p.spec.id}`;
  const desc = settingDesc(p.spec, p.store);
  return (
    <div class="rz-set-feld">
      <label class="rz-haken-zeile rz-set-schalter">
        <input
          type="checkbox"
          id={id}
          checked={settingValue(p.spec, p.store) === true}
          aria-describedby={describedBy(id, desc)}
          onChange={(e) => void commitSetting(p.spec, p.store, (e.target as HTMLInputElement).checked).then(p.onSaved)}
        />
        <span class="rz-feld-name">{tr(p.spec.name)}</span>
      </label>
      <Desc id={id} text={desc} />
    </div>
  );
}

function Choice(p: FieldProps & { spec: SettingSpec & { type: "select" } }) {
  const id = `rz-set-${p.spec.id}`;
  const desc = settingDesc(p.spec, p.store);
  const current = String(settingValue(p.spec, p.store));
  const extra = p.spec.extra;
  return (
    <div class="rz-feld rz-set-feld">
      <label for={id} class="rz-feld-name">
        {tr(p.spec.name)}
      </label>
      <div class="rz-set-zeile">
        <select
          id={id}
          aria-describedby={describedBy(id, desc)}
          onChange={(e) => void commitSetting(p.spec, p.store, value(e)).then(p.onSaved)}
        >
          {p.spec.options().map(([v, label]) => (
            <option key={v} value={v} selected={v === current}>
              {label}
            </option>
          ))}
        </select>
        {extra && (
          <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => extra.run(p.store)}>
            {tr(extra.label)}
          </button>
        )}
      </div>
      <Desc id={id} text={desc} />
    </div>
  );
}

function TextField(p: FieldProps & { spec: SettingSpec & { type: "text" } }) {
  const id = `rz-set-${p.spec.id}`;
  const desc = settingDesc(p.spec, p.store);
  const d = useDraft(String(settingValue(p.spec, p.store)));
  const [hint, setHint] = useState("");
  return (
    <div class="rz-feld rz-set-feld">
      <label for={id} class="rz-feld-name">
        {tr(p.spec.name)}
      </label>
      <input
        type="text"
        id={id}
        value={d.text}
        placeholder={p.spec.placeholder()}
        autoCapitalize="off"
        autoCorrect="off"
        spellcheck={false}
        aria-invalid={hint ? true : undefined}
        aria-describedby={describedBy(id, desc)}
        onInput={(e) => d.setDraft(value(e))}
        onChange={(e) => {
          void commitSetting(p.spec, p.store, value(e)).then((r) => {
            setHint(r.hint ?? "");
            // Not saved: what was typed stays, with the reason; saved: the field shows the stored value.
            if (r.saved) d.clear();
            p.onSaved();
          });
        }}
        onBlur={() => !hint && d.clear()}
      />
      <Desc id={id} text={desc} hint={hint} />
    </div>
  );
}

function Lines(p: FieldProps & { spec: SettingSpec & { type: "lines" } }) {
  const id = `rz-set-${p.spec.id}`;
  const desc = settingDesc(p.spec, p.store);
  const d = useDraft(String(settingValue(p.spec, p.store)));
  return (
    <div class="rz-feld rz-set-feld">
      <label for={id} class="rz-feld-name">
        {tr(p.spec.name)}
      </label>
      <textarea
        id={id}
        rows={3}
        value={d.text}
        placeholder={p.spec.placeholder()}
        spellcheck={false}
        aria-describedby={describedBy(id, desc)}
        onInput={(e) => d.setDraft(value(e))}
        onChange={(e) => void commitSetting(p.spec, p.store, value(e)).then(() => (d.clear(), p.onSaved()))}
        onBlur={d.clear}
      />
      <Desc id={id} text={desc} hint={p.spec.hints(p.store, d.text).join(" ")} />
    </div>
  );
}

/** A secret: typed once, saved in Obsidian's secret storage, never shown again; the page only says whether one is saved. */
function Secret(p: FieldProps & { spec: SettingSpec & { type: "secret" } }) {
  const id = `rz-set-${p.spec.id}`;
  const stored = p.store.secretSaved(p.spec.id);
  const name = tr(p.spec.name);
  const desc = settingDesc(p.spec, p.store);
  const [state, setState] = useState("");
  const save = (v: string) => {
    const ok = p.store.setSecret(p.spec.id, name, v);
    setState(ok ? "" : tr("setSecretFailed", { name }));
    p.onSaved();
  };
  return (
    <div class="rz-feld rz-set-feld">
      <label for={id} class="rz-feld-name">
        {name}
      </label>
      <div class="rz-set-zeile">
        <input
          type="password"
          id={id}
          autoComplete="off"
          value=""
          placeholder={stored ? tr("setSecretReplace") : p.spec.placeholder}
          aria-describedby={describedBy(id, desc)}
          onChange={(e) => {
            const input = e.target as HTMLInputElement;
            const v = input.value.trim();
            input.value = "";
            if (v) save(v);
          }}
        />
        {stored && (
          <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => save("")}>
            {tr("setRemove")}
          </button>
        )}
      </div>
      <Desc id={id} text={`${desc} ${stored ? tr("setSecretSaved") : tr("setSecretNone")}`} hint={state} />
    </div>
  );
}

function Action(p: FieldProps & { spec: SettingSpec & { type: "button" } }) {
  const id = `rz-set-${p.spec.id}`;
  const desc = settingDesc(p.spec, p.store);
  const spec = p.spec;
  return (
    <div class="rz-set-feld">
      <span class="rz-feld-name">{tr(spec.name)}</span>
      <div>
        <button
          type="button"
          id={id}
          class="rz-knopf rz-knopf-klein"
          aria-describedby={desc ? `${id}-d` : undefined}
          onClick={() =>
            spec.ui === "setup" ? p.onSetup() : void Promise.resolve(spec.run?.(p.store)).then(p.onSaved)
          }
        >
          {tr(spec.label)}
        </button>
      </div>
      <Desc id={id} text={desc} />
    </div>
  );
}

/** One setting as a field; the ones the guided changes cover (`viewStep`) are drawn there, not here. */
export function SettingField(p: FieldProps) {
  const s = p.spec;
  if (s.viewStep || (s.visible && !s.visible(p.store))) return null;
  if (s.type === "toggle") return <Toggle {...p} spec={s} />;
  if (s.type === "select") return <Choice {...p} spec={s} />;
  if (s.type === "text") return <TextField {...p} spec={s} />;
  if (s.type === "lines") return <Lines {...p} spec={s} />;
  if (s.type === "secret") return <Secret {...p} spec={s} />;
  if (s.type === "button") return <Action {...p} spec={s} />;
  return null;
}
