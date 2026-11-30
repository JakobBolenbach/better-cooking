// Settings for the user's own AI (issue #5, presets and connection test #197), part of the settings tab (src/settingsTab.ts).
import { AI_KEY_ID, endpointValid, type AiProvider } from "./ai";
import {
  AI_PRESETS,
  OTHER_PRESET,
  aiKeyNeeded,
  currentPreset,
  presetById,
  presetSettings,
  type AiPreset,
} from "./aiPresets";
import type { KeyUse } from "./aiKeyBinding";
import { testConnection } from "./aiImport";
import { secretRow, type Group, type Row, type RowContext } from "./settingsRows";
import { tr } from "./i18n";

const presetName = (p: AiPreset) => (p.id === OTHER_PRESET ? tr("setAiOther") : p.name);

/** The hint under the provider list: whether a key is needed, with the link (opened only by a click). */
function describePreset(el: HTMLElement, preset: AiPreset, use: KeyUse, needsKey: boolean, confirm: () => void) {
  el.empty();
  el.createSpan({ text: `${tr("setAiPresetDesc")} ` });
  const other = preset.id === OTHER_PRESET;
  el.createDiv({ text: other ? tr("setAiOtherHint") : preset.needsKey ? tr("setAiNeedsKey") : tr("setAiNoKey") });
  if (!other && !preset.needsKey) el.createDiv({ text: tr("setAiLocalPhone") });
  if (needsKey && use.state === "foreign")
    el.createDiv({ cls: "mod-warning", text: tr("aiKeyForeign", { host: use.host, name: presetName(preset) }) });
  if (needsKey && use.state === "unconfirmed") {
    const box = el.createDiv({ cls: "mod-warning", text: `${tr("aiKeyUnconfirmed", { host: use.host })} ` });
    box.createEl("button", { text: tr("setAiConfirm") }).addEventListener("click", confirm);
  }
  if (preset.url)
    el.createEl("a", {
      text: preset.needsKey ? tr("setAiGetKey") : tr("setAiGetProgram"),
      href: preset.url,
      attr: { target: "_blank", rel: "noopener" },
    });
}

function testRow(ctx: RowContext): Row {
  const p = ctx.plugin;
  return {
    name: tr("setAiTest"),
    desc: tr("setAiTestDesc"),
    render: (s) => {
      const out = s.descEl.createDiv();
      s.addButton((b) =>
        b.setButtonText(tr("setAiTestButton")).onClick(async () => {
          b.setDisabled(true).setButtonText(tr("setAiTestRunning"));
          out.setText("");
          const preset = currentPreset(p.settings);
          const r = await testConnection(p.ai(), p.aiKeyUse(), aiKeyNeeded(p.settings), presetName(preset));
          out.setText(r.message);
          out.toggleClass("mod-warning", !r.ok);
          out.toggleClass("mod-success", r.ok);
          b.setDisabled(false).setButtonText(tr("setAiTestButton"));
        }),
      );
    },
  };
}

export function aiGroup(ctx: RowContext): Group {
  const p = ctx.plugin;
  return {
    heading: tr("setAiHeading"),
    intro: tr("setAiIntro"),
    rows: [
      {
        name: tr("setAiPreset"),
        desc: tr("setAiPresetDesc"),
        aliases: ["Anthropic", "OpenAI", "Gemini", "Mistral", "OpenRouter", "Groq", "Ollama", "LM Studio"],
        render: (s) => {
          const describe = () =>
            describePreset(s.descEl, currentPreset(p.settings), p.aiKeyUse(), aiKeyNeeded(p.settings), () => {
              p.bindAiKey(true);
              ctx.refresh();
            });
          describe();
          ctx.onRefresh(describe);
          s.addDropdown((d) =>
            d
              .addOptions(Object.fromEntries(AI_PRESETS.map((x) => [x.id, presetName(x)])))
              .setValue(currentPreset(p.settings).id)
              .onChange(async (v) => {
                const preset = presetById(v);
                if (!preset) return;
                await p.save(presetSettings(preset));
                ctx.redraw();
              }),
          );
        },
      },
      {
        name: tr("setAiProvider"),
        visible: () => currentPreset(p.settings).id === OTHER_PRESET,
        render: (s) =>
          s.addDropdown((d) =>
            d
              .addOptions({ anthropic: tr("setAiAnthropic"), openai: tr("setAiOpenai") })
              .setValue(p.settings.aiProvider)
              .onChange(async (v) => {
                await p.save({ aiProvider: v as AiProvider, aiPreset: OTHER_PRESET });
                ctx.refresh();
              }),
          ),
      },
      {
        name: tr("setAiEndpoint"),
        desc: tr("setAiEndpointDesc"),
        render: (s) => {
          const hint = s.descEl.createDiv({ cls: "mod-warning" });
          s.addText((t) =>
            t
              .setPlaceholder("https://…")
              .setValue(p.settings.aiEndpoint)
              .onChange(async (v) => {
                const ok = endpointValid(v);
                hint.setText(ok ? "" : tr("setAiEndpointInvalid"));
                if (!ok) return;
                await p.save({ aiEndpoint: v.trim() });
                ctx.refresh();
              }),
          );
        },
      },
      {
        name: tr("setAiModel"),
        desc: tr("setAiModelDesc"),
        render: (s) =>
          s.addText((t) =>
            t.setValue(p.settings.aiModel).onChange(async (v) => {
              await p.save({ aiModel: v.trim() });
              ctx.refresh();
            }),
          ),
      },
      secretRow(ctx, AI_KEY_ID, tr("setAiKey"), tr("setAiKeyDesc"), "sk-…", (v) => p.bindAiKey(!!v)),
      testRow(ctx),
    ],
  };
}
