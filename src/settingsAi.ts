// The two rows of the own AI that only the settings tab draws itself (issue #5, presets and connection test #197): the provider list with its
// hint and the connection test. The other AI settings are drawn from the definitions (src/settingsSpecsImport.ts).
import {
  AI_PRESETS,
  aiKeyNeeded,
  currentPreset,
  presetById,
  presetName,
  presetSettings,
  type AiPreset,
} from "./aiPresets";
import type { KeyUse } from "./aiKeyBinding";
import { presetHint } from "./aiPresetHint";
import type { Row, RowContext } from "./settingsRows";
import { settingDesc } from "./settingsSpec";
import { specById } from "./settingsSpecs";
import { tr } from "./i18n";

/** The hint under the provider list, drawn from `presetHint` (src/aiPresetHint.ts). */
function describePreset(
  el: HTMLElement,
  desc: string,
  preset: AiPreset,
  use: KeyUse,
  needsKey: boolean,
  confirm: () => void,
) {
  el.empty();
  el.createSpan({ text: `${desc} ` });
  const hint = presetHint(preset, use, needsKey);
  for (const line of hint.lines) el.createDiv({ text: line });
  if (hint.warning) el.createDiv({ cls: "mod-warning", text: hint.warning });
  if (hint.unconfirmed) {
    const box = el.createDiv({ cls: "mod-warning", text: `${hint.unconfirmed} ` });
    box.createEl("button", { text: tr("setAiConfirm") }).addEventListener("click", confirm);
  }
  if (hint.link)
    el.createEl("a", { text: hint.link.text, href: hint.link.url, attr: { target: "_blank", rel: "noopener" } });
}

export function testRow(ctx: RowContext): Row {
  const p = ctx.plugin;
  return {
    name: tr(specById("aiTest").name),
    desc: settingDesc(specById("aiTest"), ctx.store),
    render: (s) => {
      const out = s.descEl.createDiv();
      s.addButton((b) =>
        b.setButtonText(tr("setAiTestButton")).onClick(async () => {
          b.setDisabled(true).setButtonText(tr("setAiTestRunning"));
          out.setText("");
          const r = await p.aiService.testAi(undefined, p.aiService.editingId());
          out.setText(r.message);
          out.toggleClass("mod-warning", !r.ok);
          out.toggleClass("mod-success", r.ok);
          b.setDisabled(false).setButtonText(tr("setAiTestButton"));
        }),
      );
    },
  };
}

/** The provider list with the hint of its state; choosing one fills address and model. */
export function presetRow(ctx: RowContext): Row {
  const p = ctx.plugin;
  return {
    name: tr(specById("aiPreset").name),
    desc: settingDesc(specById("aiPreset"), ctx.store),
    aliases: AI_PRESETS.filter((x) => x.name).map((x) => x.name),
    render: (s) => {
      const describe = () =>
        describePreset(
          s.descEl,
          settingDesc(specById("aiPreset"), ctx.store),
          currentPreset(ctx.store.settings()),
          p.aiService.aiKeyUse(undefined, undefined, p.aiService.editingId()),
          aiKeyNeeded(ctx.store.settings()),
          () => {
            p.aiService.bindAiKey(true, p.aiService.editingId());
            ctx.refresh();
          },
        );
      describe();
      ctx.onRefresh(describe);
      s.addDropdown((d) =>
        d
          .addOptions(Object.fromEntries(AI_PRESETS.map((x) => [x.id, presetName(x)])))
          .setValue(currentPreset(ctx.store.settings()).id)
          .onChange(async (v) => {
            const preset = presetById(v);
            if (!preset) return;
            await ctx.store.save(presetSettings(preset));
            ctx.redraw();
          }),
      );
    },
  };
}
