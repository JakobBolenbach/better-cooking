// Parts shared by the steps of the first-start guide (#195): the row of buttons at the bottom of a step and a select field.
import type { ComponentChildren } from "preact";
import { tr } from "../i18n";

/** Back, Skip and Next (or Done) of a step; a button that is not given is not shown. */
export function StepNav(p: {
  onBack?: () => void;
  onSkip?: () => void;
  skipLabel?: string;
  onNext?: () => void;
  nextLabel?: string;
  /** Something is being saved or tested: no button leaves the step meanwhile. */
  busy?: boolean;
}) {
  return (
    <div class="rz-setup-fuss">
      {p.onBack && (
        <button type="button" class="rz-knopf" disabled={p.busy} onClick={p.onBack}>
          {tr("back")}
        </button>
      )}
      <span class="rz-setup-fuss-platz" />
      {p.onSkip && (
        <button type="button" class="rz-knopf" disabled={p.busy} onClick={p.onSkip}>
          {p.skipLabel ?? tr("setupSkipStep")}
        </button>
      )}
      {p.onNext && (
        <button type="button" class="rz-knopf rz-knopf-haupt" disabled={p.busy} onClick={p.onNext}>
          {p.nextLabel ?? tr("next")}
        </button>
      )}
    </div>
  );
}

/** A labelled drop-down list. */
export function Select(p: {
  label: string;
  hint?: string;
  value: string;
  options: [value: string, label: string][];
  onChange: (value: string) => void;
}) {
  return (
    <label class="rz-feld">
      <span class="rz-feld-name">{p.label}</span>
      <select class="dropdown" value={p.value} onChange={(e) => p.onChange((e.target as HTMLSelectElement).value)}>
        {p.options.map(([value, label]) => (
          <option key={value} value={value} selected={value === p.value}>
            {label}
          </option>
        ))}
      </select>
      {p.hint && <span class="rz-leise rz-setup-hinweis">{p.hint}</span>}
    </label>
  );
}

/** A heading and text of a step. */
export function StepHead(p: { title: string; children?: ComponentChildren }) {
  return (
    <>
      <h2 id="rz-setup-ueberschrift" class="rz-setup-ueberschrift" tabIndex={-1}>
        {p.title}
      </h2>
      {p.children}
    </>
  );
}
