// The rows of the settings tab, drawn from the one definition (src/settingsSpec.ts, #250): a generic row per kind of setting,
// and the few rows that only the tab draws itself (recipe folder with suggestions, provider hint, connection test). The page
// "Settings" of the view draws the same definitions with src/ui/settingsFields.tsx.
import type { Setting } from "obsidian";
import { AI_KEY_ID } from "./ai";
import { closeSettings } from "./settingsDialog";
import { CATEGORIES } from "./settingsCategories";
import {
  assertNever,
  buttonKind,
  commitSetting,
  settingDesc,
  settingValue,
  settingVisible,
  type SettingSpec,
} from "./settingsSpec";
import { specsIn } from "./settingsSpecs";
import { aiKeyRow, presetRow, testRow } from "./settingsAi";
import { aiListRow } from "./settingsAiListTab";
import { folderRow, secretRow, type Group, type Row, type RowContext } from "./settingsRows";
import { tr } from "./i18n";

/** Rows the tab draws on its own, by id of the definition. */
const OWN: Record<string, (ctx: RowContext) => Row> = {
  folder: folderRow,
  aiList: aiListRow,
  aiPreset: presetRow,
  aiTest: testRow,
  [AI_KEY_ID]: aiKeyRow,
};

type Controls<T extends SettingSpec["type"]> = (
  ctx: RowContext,
  spec: SettingSpec & { type: T },
  s: Setting,
) => HTMLElement | undefined;

/** What a change does to the other rows: their descriptions are brought up to date, and a row that changes names draws the tab again. */
const afterChange = (ctx: RowContext, spec: SettingSpec) => {
  const key = () => spec.redrawWhen?.(ctx.store.settings());
  const drawn = key();
  return (saved: boolean, settled = true) => {
    if (!saved) return;
    ctx.refresh();
    // A text field draws the tab again only when it is left (`settled`): a redraw on a key would take the cursor away.
    if (spec.redraw || (settled && spec.redrawWhen && key() !== drawn)) ctx.redraw();
  };
};

const CONTROLS: { [T in SettingSpec["type"]]?: Controls<T> } = {
  toggle: (ctx, spec, s) => {
    const after = afterChange(ctx, spec);
    s.addToggle((t) =>
      t
        .setValue(settingValue(spec, ctx.store) === true)
        .onChange(async (v) => after((await commitSetting(spec, ctx.store, v)).saved)),
    );
    return undefined;
  },
  select: (ctx, spec, s) => {
    const after = afterChange(ctx, spec);
    s.addDropdown((d) =>
      d
        .addOptions(Object.fromEntries(spec.options()))
        .setValue(String(settingValue(spec, ctx.store)))
        .onChange(async (v) => after((await commitSetting(spec, ctx.store, v)).saved)),
    );
    const extra = spec.extra;
    if (extra) s.addButton((b) => b.setButtonText(tr(extra.label)).onClick(() => extra.run(ctx.store)));
    return undefined;
  },
  text: (ctx, spec, s) => {
    const after = afterChange(ctx, spec);
    const hint = s.descEl.createDiv({ cls: "mod-warning" });
    // Saved on every key as before; a value that is not valid is told when the field is left, not on every key.
    s.addText((t) => {
      t.setPlaceholder(spec.placeholder())
        .setValue(String(settingValue(spec, ctx.store)))
        .onChange(async (v) => {
          const r = await commitSetting(spec, ctx.store, v);
          if (r.saved) hint.setText("");
          after(r.saved, false);
        });
      t.inputEl.addEventListener("change", () => {
        const r = spec.parse(t.getValue(), ctx.store.settings());
        hint.setText(r.ok ? "" : (r.hint ?? ""));
        if (spec.redrawWhen) after(r.ok);
      });
    });
    return hint;
  },
  lines: (ctx, spec, s) => {
    const hint = s.descEl.createDiv({ cls: "mod-warning" });
    const show = (text: string) => hint.setText(spec.hints(ctx.store, text).join(" "));
    s.addTextArea((t) => {
      t.setPlaceholder(spec.placeholder())
        .setValue(String(settingValue(spec, ctx.store)))
        .onChange(async (v) => {
          show(v);
          await commitSetting(spec, ctx.store, v);
        });
      t.inputEl.rows = 3;
    });
    show(String(settingValue(spec, ctx.store)));
    return hint;
  },
  button: (ctx, spec, s) => {
    s.addButton((b) =>
      b.setButtonText(tr(spec.label)).onClick(async () => {
        const kind = buttonKind(spec);
        // The settings dialog covers the view: close it first, then open what the button leads to.
        const leave = (start: Parameters<typeof ctx.plugin.open>[0]) => {
          closeSettings(ctx.app);
          void ctx.plugin.open(start);
        };
        switch (kind) {
          case "setup":
            return leave({ setup: true });
          case "news":
            return leave({ whatsNew: true });
          case "stores":
            return leave({ page: "stores" });
          case "run":
            await spec.run?.(ctx.store);
            return ctx.redraw();
          default:
            return assertNever(kind);
        }
      }),
    );
    return undefined;
  },
};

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
    visible: spec.visible && (() => settingVisible(spec, st)),
    render: (s) => {
      const draw = CONTROLS[spec.type] as Controls<typeof spec.type> | undefined;
      const hint = draw?.(ctx, spec, s);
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
