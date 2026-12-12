// Step "Your own AI" of the first-start guide (#195): provider, key, test. Test and "Use this AI" work on a draft:
// Test sends one tiny request to the address of the chosen provider and saves nothing; "Use this AI" saves provider,
// model and key (the key is bound to the address it is saved for, src/aiKeyBinding.ts) and sets the way of importing, but
// only when the AI can be used. Later and Back write nothing.
import { useState } from "preact/hooks";
import { presetHint } from "../aiPresetHint";
import { AI_PRESETS, OTHER_PRESET, presetById, presetName } from "../aiPresets";
import type { TestResult } from "../aiTest";
import { tr } from "../i18n";
import { specName } from "../settingsSpecs";
import { AI_KEY_ID } from "../ai";
import { Select, StepHead, StepNav } from "./setupNav";
import type { StepProps } from "./setupSteps";

export function AiStep(p: StepProps) {
  const h = p.host;
  const ai = h.ai();
  const [preset, setPreset] = useState(ai.preset);
  const [key, setKey] = useState("");
  // The model that is set now; another provider fills in its suggestion (#218). Empty: the suggestion counts.
  const [model, setModel] = useState(ai.model);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Pick<TestResult, "ok" | "message"> | null>(null);
  const chosen = presetById(preset) ?? presetById(ai.preset)!;
  const other = chosen.id === OTHER_PRESET;
  // The key state of the chosen provider as the host knows it: a saved key counts only for the address it is bound to.
  const cand = preset === ai.preset ? ai : h.ai(preset);
  const keyState = cand.state;
  const needsKey = cand.needsKey;
  const current = presetById(ai.preset);
  const draft = { preset, key: key.trim(), model: model.trim() };
  const hint = presetHint(chosen, { key: null, state: keyState, host: cand.host }, needsKey);

  const test = async () => {
    setBusy(true);
    setResult(null);
    setResult(await h.testAi(draft));
    setBusy(false);
  };
  const use = async () => {
    setBusy(true);
    const ok = await (p.keepWay ? h.useAi(draft, { keepWay: true }) : h.useAi(draft));
    setBusy(false);
    if (ok) p.onNext();
    else setResult({ ok: false, message: tr(p.alone ? "setupAiNotReadyAlone" : "setupAiNotReady") });
  };
  // Another AI of the same address has a key here: it can be taken over instead of typing one. Not over a key that is saved
  // (an unconfirmed one may be good) and not once something is typed, so the button does what it says.
  const offers =
    needsKey && !other && !key.trim() && (keyState === "none" || keyState === "foreign") ? (cand.sources ?? []) : [];
  const takeKey = async (from: { id: string; label: string }) => {
    setBusy(true);
    const ok = await (p.keepWay
      ? h.useAi({ ...draft, keyFrom: from.id }, { keepWay: true })
      : h.useAi({ ...draft, keyFrom: from.id }));
    setBusy(false);
    if (ok) return p.onNext();
    // One message: the source is no longer allowed for this address, or the secret storage refused (the settings stay as they were).
    const allowed = (h.ai(preset).sources ?? []).some((x) => x.id === from.id);
    setResult({
      ok: false,
      message: allowed
        ? tr("setSecretFailed", { name: specName(AI_KEY_ID) })
        : tr("setupAiKeyGone", { name: from.label }),
    });
  };
  const options = AI_PRESETS.filter((x) => x.id !== OTHER_PRESET || ai.preset === OTHER_PRESET).map(
    (x) => [x.id, presetName(x)] as [string, string],
  );
  const keyWord =
    ai.state !== "none" ? tr("setupAiKeySaved") : ai.needsKey ? tr("setupAiKeyNone") : tr("setupAiKeyNotNeeded");

  return (
    <>
      <StepHead title={tr("setupAiTitle")}>
        <p>{tr("setupAiText")}</p>
        {current && (ai.ready || ai.state !== "none") && (
          <p class="rz-ordner-hinweis">{tr("setupAiCurrent", { name: presetName(current), key: keyWord })}</p>
        )}
      </StepHead>
      <Select
        label={specName("aiPreset")}
        value={preset}
        options={options}
        onChange={(v) => {
          setPreset(v);
          setModel(v === ai.preset ? ai.model : (presetById(v)?.model ?? ""));
        }}
      />
      {hint.lines.map((line) => (
        <p key={line} class="rz-leise">
          {line}
        </p>
      ))}
      {other ? (
        <>
          <p>{tr("setupAiOwnServer")}</p>
          <div>
            <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => p.onSettings("ai")}>
              {tr("setupWayProcessorSettings")}
            </button>
          </div>
        </>
      ) : (
        <>
          {hint.warning && <p class="rz-setup-warnung">{hint.warning}</p>}
          {hint.unconfirmed && (
            <p class="rz-setup-warnung">
              {hint.unconfirmed}{" "}
              <button type="button" class="rz-knopf rz-knopf-klein" onClick={h.confirmKey}>
                {tr("setAiConfirm")}
              </button>
            </p>
          )}
          {offers.map((s) => (
            <p key={s.id}>
              <button type="button" class="rz-knopf rz-knopf-klein" disabled={busy} onClick={() => void takeKey(s)}>
                {tr("aiListUseKey", { name: s.label })}
              </button>
            </p>
          ))}
          {needsKey && (
            <label class="rz-feld">
              <span class="rz-feld-name">{specName(AI_KEY_ID)}</span>
              <input
                type="password"
                autoComplete="off"
                value={key}
                placeholder={keyState === "ok" ? tr("setSecretReplace") : "sk-…"}
                onInput={(e) => setKey((e.target as HTMLInputElement).value)}
              />
            </label>
          )}
          <label class="rz-feld">
            <span class="rz-feld-name">{specName("aiModel")}</span>
            <input
              type="text"
              value={model}
              placeholder={chosen.model}
              onInput={(e) => setModel((e.target as HTMLInputElement).value)}
            />
            <span class="rz-leise rz-setup-hinweis">{tr("setAiModelDesc")}</span>
          </label>
          {hint.link && (
            <p>
              <a href={hint.link.url} target="_blank" rel="noopener">
                {hint.link.text}
              </a>
            </p>
          )}
        </>
      )}
      <div class="rz-setup-test">
        <button type="button" class="rz-knopf" disabled={busy} onClick={() => void test()}>
          {busy ? tr("setAiTestRunning") : tr("setAiTestButton")}
        </button>
        <p class={`rz-setup-ergebnis${result ? (result.ok ? " ok" : " warn") : ""}`} role="status" aria-live="polite">
          {result?.message ?? ""}
        </p>
      </div>
      <p class="rz-leise rz-setup-hinweis">{tr(p.alone ? "setupAiBackKeeps" : "setupAiKeepsWay")}</p>
      <StepNav
        onBack={p.onBack}
        onSkip={p.onSkip}
        skipLabel={tr("setupLater")}
        onNext={() => void use()}
        nextLabel={tr("setupAiUse")}
        busy={busy}
      />
    </>
  );
}
