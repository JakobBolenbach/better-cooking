// The rows of the settings tab, drawn from the one definition (src/settingsSpec.ts, #250): a generic row per kind of setting,
// and the few rows that only the tab draws itself (recipe folder with suggestions, provider hint, connection test). The page
// "Settings" of the view draws the same definitions with src/ui/settingsFields.tsx.
import type { Setting } from "obsidian";
import { closeSettings } from "./settingsDialog";
import { CATEGORIES } from "./settingsCategories";
import { commitSetting, settingDesc, settingValue, type SettingSpec } from "./settingsSpec";
import { specsIn } from "./settingsSpecs";
import { presetRow, testRow } from "./settingsAi";
import { folderRow, secretRow, type Group, type Row, type RowContext } from "./settingsRows";
import { tr } from "./i18n";

/** Rows the tab draws on its own, by id of the definition. */
const OWN: Record<string, (ctx: RowContext) => Row> = {
  folder: folderRow,
  aiPreset: presetRow,
  aiTest: testRow,
};

/** Draws the controls; returns the element for a warning in the description, if the kind has one. */
function controls(ctx: RowContext, spec: SettingSpec, s: Setting): HTMLElement | undefined {
  const st = ctx.store;
  const after = (saved: boolean) => {
    if (!saved) return;
    ctx.refresh();
    if (spec.redraw) ctx.redraw();
  };
  if (spec.type === "toggle")
    s.addToggle((t) =>
      t
        .setValue(settingValue(spec, st) === true)
        .onChange(async (v) => after((await commitSetting(spec, st, v)).saved)),
    );
  else if (spec.type === "select") {
    s.addDropdown((d) =>
      d
        .addOptions(Object.fromEntries(spec.options()))
        .setValue(String(settingValue(spec, st)))
        .onChange(async (v) => after((await commitSetting(spec, st, v)).saved)),
    );
    const extra = spec.extra;
    if (extra) s.addButton((b) => b.setButtonText(tr(extra.label)).onClick(() => extra.run(st)));
  } else if (spec.type === "text") {
    const hint = s.descEl.createDiv({ cls: "mod-warning" });
    s.addText((t) =>
      t
        .setPlaceholder(spec.placeholder())
        .setValue(String(settingValue(spec, st)))
        .onChange(async (v) => {
          const r = await commitSetting(spec, st, v);
          hint.setText(r.hint ?? "");
          after(r.saved);
        }),
    );
    return hint;
  } else if (spec.type === "lines") {
    const hint = s.descEl.createDiv({ cls: "mod-warning" });
    const show = (text: string) => hint.setText(spec.hints(st, text).join(" "));
    s.addTextArea((t) => {
      t.setPlaceholder(spec.placeholder())
        .setValue(String(settingValue(spec, st)))
        .onChange(async (v) => {
          show(v);
          await commitSetting(spec, st, v);
        });
      t.inputEl.rows = 3;
    });
    show(String(settingValue(spec, st)));
    return hint;
  } else if (spec.type === "button") {
    s.addButton((b) =>
      b.setButtonText(tr(spec.label)).onClick(async () => {
        if (spec.ui === "setup") {
          // The settings dialog covers the view: close it first, then open the guide.
          closeSettings(ctx.app);
          void ctx.plugin.open({ setup: true });
        } else {
          await spec.run?.(st);
          ctx.redraw();
        }
      }),
    );
  }
  return undefined;
}

/** One row for one definition. */
export function specRow(ctx: RowContext, spec: SettingSpec): Row {
  const own = OWN[spec.id];
  if (own) return own(ctx);
  const st = ctx.store;
  if (spec.type === "secret") {
    const row = secretRow(ctx, spec.id, tr(spec.name), settingDesc(spec, st), spec.placeholder);
    return { ...row, aliases: spec.aliases };
  }
  return {
    name: tr(spec.name),
    desc: settingDesc(spec, st) || undefined,
    aliases: spec.aliases,
    visible: spec.visible && (() => spec.visible!(st)),
    render: (s) => {
      const hint = controls(ctx, spec, s);
      // Other rows change what this one says (the processor in use, the file in use); the warning stays below it.
      if (spec.desc)
        ctx.onRefresh(() => {
          s.setDesc(settingDesc(spec, st));
          if (hint) s.descEl.appendChild(hint);
        });
    },
  };
}

/** All groups of the tab: a line about the view, then one group per category. */
export function specGroups(ctx: RowContext): Group[] {
  return [
    { intro: tr("settingsTabHint"), rows: [] },
    ...CATEGORIES.map((c) => ({
      heading: tr(c.name),
      intro: c.id === "ai" ? `${tr(c.desc)} ${tr("setFetchIntro")} ${tr("setAiIntro")}` : tr(c.desc),
      rows: specsIn(c.id).map((s) => specRow(ctx, s)),
    })),
  ];
}
