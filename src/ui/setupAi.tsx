// Step "Your own AI" of the first-start guide (#195): provider, key, test. The key goes to Obsidian's secret storage through
// the host, bound to the address it is saved for (src/aiKeyBinding.ts). Nothing is sent before the user presses Test.
import { useState } from "preact/hooks";
import { AI_PRESETS, OTHER_PRESET, presetById, presetName } from "../aiPresets";
import type { TestResult } from "../aiTest";
import { tr } from "../i18n";
import { Select, StepHead, StepNav } from "./setupNav";
import type { StepProps } from "./setupSteps";

export function AiStep(p: StepProps) {
  const h = p.host;
  const ai = h.ai();
  const [preset, setPreset] = useState(ai.preset);
  const [key, setKey] = useState("");
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TestResult | { ok: false; message: string } | null>(null);
  const chosen = presetById(preset) ?? presetById(ai.preset)!;
  const other = chosen.id === OTHER_PRESET;
  // A key belongs to the provider it was saved for: until the choice is applied, the saved one is not this provider's.
  const unchanged = preset === ai.preset;
  const keyState = unchanged ? ai.state : "none";
  const needsKey = unchanged ? ai.needsKey : chosen.needsKey;
  const current = presetById(ai.preset);

  const apply = async () => {
    await h.saveAi({ preset, key: key.trim(), model: model.trim() });
    setKey("");
  };
  const test = async () => {
    setBusy(true);
    setResult(null);
    await apply();
    setResult(await h.testAi());
    setBusy(false);
  };
  const use = async () => {
    setBusy(true);
    await apply();
    setBusy(false);
    if (h.useAi()) p.onNext();
    else setResult({ ok: false, message: tr("setupAiNotReady") });
  };
  const options = AI_PRESETS.filter((x) => x.id !== OTHER_PRESET || ai.preset === OTHER_PRESET).map(
    (x) => [x.id, presetName(x)] as [string, string],
  );
  const keyWord =
    ai.state === "ok" || ai.state === "unconfirmed" || ai.state === "foreign"
      ? tr("setupAiKeySaved")
      : ai.needsKey
        ? tr("setupAiKeyNone")
        : tr("setupAiKeyNotNeeded");

  return (
    <>
      <StepHead title={tr("setupAiTitle")}>
        <p>{tr("setupAiText")}</p>
        {current && (ai.ready || ai.state !== "none") && (
          <p class="rz-ordner-hinweis">{tr("setupAiCurrent", { name: presetName(current), key: keyWord })}</p>
        )}
      </StepHead>
      <Select label={tr("setAiPreset")} value={preset} options={options} onChange={setPreset} />
      {other ? (
        <>
          <p class="rz-leise">{tr("setAiOtherHint")}</p>
          <p>{tr("setupAiOwnServer")}</p>
          <div>
            <button type="button" class="rz-knopf rz-knopf-klein" onClick={h.openSettings}>
              {tr("setupWayProcessorSettings")}
            </button>
          </div>
        </>
      ) : (
        <>
          <p class="rz-leise">{needsKey ? tr("setAiNeedsKey") : tr("setAiNoKey")}</p>
          {!needsKey && <p class="rz-leise">{tr("setAiLocalPhone")}</p>}
          {needsKey && keyState === "foreign" && (
            <p class="rz-setup-warnung">{tr("aiKeyForeign", { host: ai.host, name: presetName(chosen) })}</p>
          )}
          {needsKey && keyState === "unconfirmed" && (
            <p class="rz-setup-warnung">
              {tr("aiKeyUnconfirmed", { host: ai.host })}{" "}
              <button type="button" class="rz-knopf rz-knopf-klein" onClick={h.confirmKey}>
                {tr("setAiConfirm")}
              </button>
            </p>
          )}
          {needsKey && (
            <label class="rz-feld">
              <span class="rz-feld-name">{tr("setAiKey")}</span>
              <input
                type="password"
                autoComplete="off"
                value={key}
                placeholder={keyState === "ok" ? tr("setSecretReplace") : "sk-…"}
                onInput={(e) => setKey((e.target as HTMLInputElement).value)}
              />
            </label>
          )}
          {!chosen.model && (
            <label class="rz-feld">
              <span class="rz-feld-name">{tr("setAiModel")}</span>
              <input type="text" value={model} onInput={(e) => setModel((e.target as HTMLInputElement).value)} />
              <span class="rz-leise rz-setup-hinweis">{tr("setAiModelDesc")}</span>
            </label>
          )}
          {chosen.url && (
            <p>
              <a href={chosen.url} target="_blank" rel="noopener">
                {needsKey ? tr("setAiGetKey") : tr("setAiGetProgram")}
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
      <p class="rz-leise rz-setup-hinweis">{tr("setupAiKeepsWay")}</p>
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
