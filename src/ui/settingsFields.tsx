// The fields of the page "Settings" (#250): one component per kind of setting, drawn from the same definitions the settings tab uses
// (src/settingsSpec.ts) and saved through the same `commitSetting`. Each shows one short sentence; the long explanation of the tab
// is behind "More". A text is saved shortly after typing stops (and when the field is left, the page closes or the app is hidden), so
// nothing typed is lost and a phone keyboard is not interrupted; what was typed stays in the field until it is left.
import { Disclosure } from "./disclosure";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import {
  assertNever,
  buttonKind,
  commitSetting,
  secretState,
  settingDesc,
  settingValue,
  drawnInView,
  type SettingSpec,
} from "../settingsSpec";
import type { SettingsStore } from "../settingsStore";

export interface FieldProps {
  spec: SettingSpec;
  store: SettingsStore;
  /** Something was written: the page draws again. */
  onSaved: () => void;
  /** The button "Run the setup again". */
  onSetup: () => void;
  /** The button "Open Stores & prices". */
  onStores: () => void;
  /** The button "Show what's new". */
  onNews: () => void;
}

type Of<T extends SettingSpec["type"]> = FieldProps & { spec: SettingSpec & { type: T } };

/** How long typing may pause before the text is saved. */
const SAVE_AFTER_MS = 600;

const value = (e: Event) => (e.target as HTMLInputElement).value;
const idOf = (spec: SettingSpec) => `rz-set-${spec.id}`;
const describedBy = (id: string, brief: boolean) => `${brief ? `${id}-d ` : ""}${id}-h`;

/**
 * The text of a field: what is typed (`draft`) until the field is left. It is saved debounced while typing (`final` false: a
 * text that is not valid yet is left alone and only judged when the field is left), and at once when the field is left, the page
 * is closed (unmount) or the app goes to the background (`pagehide`, `visibilitychange`), so a draft is not lost. `save` resolves
 * to whether the text was written; a text that was not written stays in the field, and so stays pending for the next flush.
 * `scope` says whose value the field shows (the AI being edited): when it changes, a draft that was not written is dropped, so
 * it does not go to the other AI.
 */
function useDraft(
  shown: string,
  save: (text: string, final: boolean) => Promise<boolean> | boolean,
  scope = "",
  onScope?: () => void,
) {
  const [draft, setDraft] = useState<{ scope: string; text: string } | null>(null);
  const pending = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  /** The save that runs now, and the result of the last one: a flush with nothing new answers with these. */
  const running = useRef<Promise<boolean> | null>(null);
  const lastOk = useRef(true);
  const saver = useRef(save);
  saver.current = save;
  const flush = async (final = true): Promise<boolean> => {
    window.clearTimeout(timer.current);
    const text = pending.current;
    if (text === null) return running.current ?? lastOk.current;
    const run = (async () => {
      try {
        return await saver.current(text, final);
      } catch {
        return false;
      }
    })();
    running.current = run;
    const ok = await run;
    if (running.current === run) running.current = null;
    lastOk.current = ok;
    if (ok && pending.current === text) pending.current = null;
    return ok;
  };
  const was = useRef(scope);
  useEffect(() => {
    if (was.current === scope) return;
    was.current = scope;
    window.clearTimeout(timer.current);
    pending.current = null;
    lastOk.current = true;
    onScope?.();
  }, [scope]);
  useEffect(() => {
    const away = () => void flush();
    const hidden = () => activeDocument.visibilityState === "hidden" && away();
    window.addEventListener("pagehide", away);
    activeDocument.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", away);
      activeDocument.removeEventListener("visibilitychange", hidden);
      away();
    };
  }, []);
  return {
    text: draft && draft.scope === scope ? draft.text : shown,
    type: (text: string) => {
      setDraft({ scope, text });
      pending.current = text;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(false), SAVE_AFTER_MS);
    },
    /** The field was left. */
    leave: async () => {
      if (await flush()) setDraft(null);
    },
  };
}

/** The AI the AI rows show now (""  for a store without the list): the scope of a draft. */
const editedAi = (store: SettingsStore) => store.aiList?.().editing() ?? "";

/** The short sentence, "More" with the long explanation, and the line for a hint that is announced when it changes. */
function Frame(p: {
  spec: SettingSpec;
  store: SettingsStore;
  hint?: string;
  extra?: string;
  children?: ComponentChildren;
}) {
  const id = idOf(p.spec);
  const long = settingDesc(p.spec, p.store);
  return (
    <>
      {p.children}
      {p.spec.brief && (
        <span id={`${id}-d`} class="rz-leise rz-setup-hinweis">
          {tr(p.spec.brief)}
          {p.extra ? ` ${p.extra}` : ""}
        </span>
      )}
      <span id={`${id}-h`} class="rz-setup-warnung" role="status" aria-live="polite">
        {p.hint ?? ""}
      </span>
      {long && (
        <Disclosure
          class="rz-set-mehr"
          closedLabel={tr("settingsMore")}
          openLabel={tr("settingsLess")}
          closedAria={tr("settingsMoreAbout", { name: tr(p.spec.name) })}
          openAria={tr("settingsLessAbout", { name: tr(p.spec.name) })}
        >
          <p class="rz-leise rz-setup-hinweis">{long}</p>
        </Disclosure>
      )}
    </>
  );
}

function Label(p: { spec: SettingSpec }) {
  return (
    <label for={idOf(p.spec)} class="rz-feld-name">
      {tr(p.spec.name)}
    </label>
  );
}

function Toggle(p: Of<"toggle">) {
  const id = idOf(p.spec);
  return (
    <div class="rz-set-feld">
      <Frame spec={p.spec} store={p.store}>
        <label class="rz-haken-zeile rz-set-schalter">
          <input
            type="checkbox"
            id={id}
            checked={settingValue(p.spec, p.store) === true}
            aria-describedby={describedBy(id, true)}
            onChange={(e) =>
              void commitSetting(p.spec, p.store, (e.target as HTMLInputElement).checked).then(p.onSaved)
            }
          />
          <span class="rz-feld-name">{tr(p.spec.name)}</span>
        </label>
      </Frame>
    </div>
  );
}

function Choice(p: Of<"select">) {
  const id = idOf(p.spec);
  const current = String(settingValue(p.spec, p.store));
  const extra = p.spec.extra;
  return (
    <div class="rz-feld rz-set-feld">
      <Label spec={p.spec} />
      <div class="rz-set-zeile">
        <select
          class="dropdown"
          id={id}
          aria-describedby={describedBy(id, true)}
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
      <Frame spec={p.spec} store={p.store} />
    </div>
  );
}

/** The warning about the saved AI key for this address, with Confirm when the key only needs confirming (the tab shows the same). */
function KeyNotice(p: { store: SettingsStore; onSaved: () => void }) {
  const n = p.store.aiKeyNotice();
  if (!n) return null;
  return (
    <p class="rz-setup-warnung" role="status">
      {n.text}{" "}
      {n.confirmable && (
        <button
          type="button"
          class="rz-knopf rz-knopf-klein"
          onClick={() => {
            p.store.confirmAiKey();
            p.onSaved();
          }}
        >
          {tr("setAiConfirm")}
        </button>
      )}
    </p>
  );
}

function TextField(p: Of<"text">) {
  const id = idOf(p.spec);
  const [hint, setHint] = useState("");
  const stored = String(settingValue(p.spec, p.store));
  const d = useDraft(
    stored,
    async (text, final) => {
      if (text === stored) return true;
      const r = await commitSetting(p.spec, p.store, text);
      // While typing, a text that is not valid yet says nothing; it is judged when the field is left.
      if (r.saved || final) setHint(r.hint ?? "");
      if (r.saved) p.onSaved();
      return r.saved;
    },
    editedAi(p.store),
    () => setHint(""),
  );
  return (
    <div class="rz-feld rz-set-feld">
      <Label spec={p.spec} />
      <input
        type="text"
        id={id}
        value={d.text}
        placeholder={p.spec.placeholder()}
        autoCapitalize="off"
        autoCorrect="off"
        spellcheck={false}
        aria-invalid={hint ? true : undefined}
        aria-describedby={describedBy(id, true)}
        onInput={(e) => d.type(value(e))}
        onChange={() => void d.leave()}
        onBlur={() => void d.leave()}
      />
      <Frame spec={p.spec} store={p.store} hint={hint} />
      {p.spec.notice === "aiKey" && <KeyNotice store={p.store} onSaved={p.onSaved} />}
    </div>
  );
}

function Lines(p: Of<"lines">) {
  const id = idOf(p.spec);
  const stored = String(settingValue(p.spec, p.store));
  // The warnings are announced when the text is saved, not on every key.
  const [hint, setHint] = useState<string | null>(null);
  const d = useDraft(
    stored,
    async (text) => {
      if (text !== stored) await commitSetting(p.spec, p.store, text);
      setHint(p.spec.hints(p.store, text).join(" "));
      p.onSaved();
      return true;
    },
    editedAi(p.store),
    () => setHint(null),
  );
  return (
    <div class="rz-feld rz-set-feld">
      <Label spec={p.spec} />
      <textarea
        id={id}
        rows={3}
        value={d.text}
        placeholder={p.spec.placeholder()}
        spellcheck={false}
        aria-describedby={describedBy(id, true)}
        onInput={(e) => d.type(value(e))}
        onChange={() => void d.leave()}
        onBlur={() => void d.leave()}
      />
      <Frame spec={p.spec} store={p.store} hint={hint ?? p.spec.hints(p.store, stored).join(" ")} />
    </div>
  );
}

/** A secret: typed once, saved in Obsidian's secret storage, never shown again; the page only says whether one is saved. A failure is told by the store. */
function Secret(p: Of<"secret">) {
  const id = idOf(p.spec);
  const input = useRef<HTMLInputElement>(null);
  const stored = p.store.secretSaved(p.spec.id);
  const name = tr(p.spec.name);
  const save = (v: string) => {
    const ok = p.store.setSecret(p.spec.id, name, v);
    p.onSaved();
    return ok;
  };
  return (
    <div class="rz-feld rz-set-feld">
      <Label spec={p.spec} />
      <div class="rz-set-zeile">
        <input
          ref={input}
          type="password"
          id={id}
          autoComplete="off"
          placeholder={stored ? tr("setSecretReplace") : p.spec.placeholder}
          aria-describedby={describedBy(id, true)}
          onChange={() => {
            const v = input.current?.value.trim() ?? "";
            if (v && save(v) && input.current) input.current.value = "";
          }}
        />
        {stored && (
          <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => save("")}>
            {tr("setRemove")}
          </button>
        )}
      </div>
      <Frame spec={p.spec} store={p.store} extra={secretState(p.store, p.spec.id)} />
    </div>
  );
}

/** What a button of the settings does when tapped. */
function press(p: Of<"button">) {
  const kind = buttonKind(p.spec);
  switch (kind) {
    case "setup":
      return p.onSetup();
    case "stores":
      return p.onStores();
    case "news":
      return p.onNews();
    case "run":
      return void Promise.resolve(p.spec.run?.(p.store)).then(p.onSaved);
    default:
      return assertNever(kind);
  }
}

function Action(p: Of<"button">) {
  const spec = p.spec;
  return (
    <div class="rz-set-feld">
      <span class="rz-feld-name">{tr(spec.name)}</span>
      <div>
        <button
          type="button"
          id={idOf(spec)}
          class="rz-knopf rz-knopf-klein"
          aria-describedby={describedBy(idOf(spec), true)}
          onClick={() => press(p)}
        >
          {tr(spec.label)}
        </button>
      </div>
      <Frame spec={spec} store={p.store} />
    </div>
  );
}

/** One setting as a field; the ones the guided changes cover (`viewStep`) are drawn there, not here. */
export function SettingField(p: FieldProps) {
  const s = p.spec;
  if (!drawnInView(s, p.store)) return null;
  if (s.type === "toggle") return <Toggle {...p} spec={s} />;
  if (s.type === "select") return <Choice {...p} spec={s} />;
  if (s.type === "text") return <TextField {...p} spec={s} />;
  if (s.type === "lines") return <Lines {...p} spec={s} />;
  if (s.type === "secret") return <Secret {...p} spec={s} />;
  if (s.type === "button") return <Action {...p} spec={s} />;
  return null;
}
