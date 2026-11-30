// The general settings of the tab (interface, folder, appearance, note format, lists), part of src/settingsTab.ts.
import { folderRow, linesRow, type Group, type Row, type RowContext } from "./settingsRows";
import { setupRow } from "./settingsSetup";
import { FIELD_IDS, makeNoteFormat } from "./noteFormat";
import type { ColorMode, Palette } from "./types";
import { tr, type LanguageSetting, type NoteLangSetting } from "./i18n";

/** Row for the path of a list note: what the user chose (empty: automatic) and, below, the file in use (issue #76). */
export function listNoteRow(
  ctx: RowContext,
  kind: "shoppingList" | "mealPlan",
  name: "setShoppingList" | "setMealPlan",
  desc: "setShoppingListDesc" | "setMealPlanDesc",
): Row {
  const p = ctx.plugin;
  const inUse = () => `${tr(desc)} ${tr("listInUse", { file: p.lists.choice(kind).path })}`;
  return {
    name: tr(name),
    desc: inUse(),
    render: (s) =>
      s.addText((t) => {
        t.setPlaceholder(tr("listAutomatic"))
          .setValue(p.settings[kind])
          .onChange(async (v) => {
            await p.save({ [kind]: v.trim() });
            s.setDesc(inUse());
          });
        ctx.onRefresh(() => {
          s.setDesc(inUse());
        });
      }),
  };
}

export function generalGroup(ctx: RowContext): Group {
  const p = ctx.plugin;
  return {
    rows: [
      {
        name: tr("setLanguage"),
        desc: tr("setLanguageDesc"),
        aliases: ["Sprache", "Language"],
        render: (s) =>
          s.addDropdown((d) =>
            d
              .addOptions({ auto: tr("languageAuto"), de: "Deutsch", en: "English" })
              .setValue(p.settings.language)
              .onChange(async (v) => {
                await p.save({ language: v as LanguageSetting });
                // The names of all rows change: index the tab again for the search (1.13+) and draw it in the new
                // language. There is no API to redraw a tab, so `display()` does it; `visible` of the rows is read
                // again by that, so conditional rows stay right.
                ctx.redraw();
              }),
          ),
      },
      folderRow(ctx),
      {
        name: tr("appearance"),
        desc: tr("setAppearanceDesc"),
        render: (s) =>
          s.addDropdown((d) =>
            d
              .addOptions({ system: tr("modeAuto"), hell: tr("modeLight"), dunkel: tr("modeDark") })
              .setValue(p.settings.mode)
              .onChange((v) => void p.save({ mode: v as ColorMode })),
          ),
      },
      {
        name: tr("setColors"),
        desc: tr("setColorsDesc"),
        aliases: ["Style Settings", "Theme"],
        render: (s) =>
          s.addDropdown((d) =>
            d
              .addOptions({ kitchen: tr("colorsKitchen"), calm: tr("colorsCalm"), obsidian: tr("colorsObsidian") })
              .setValue(p.settings.palette)
              .onChange((v) => void p.save({ palette: v as Palette })),
          ),
      },
      {
        name: tr("setOpenOnStartup"),
        render: (s) =>
          s.addToggle((t) => t.setValue(p.settings.openOnStartup).onChange((v) => void p.save({ openOnStartup: v }))),
      },
      setupRow(ctx),
      {
        name: tr("setWhatsNew"),
        desc: tr("setWhatsNewDesc"),
        render: (s) =>
          s.addToggle((t) => t.setValue(p.settings.showWhatsNew).onChange((v) => void p.save({ showWhatsNew: v }))),
      },
      {
        name: tr("setNoteFormat"),
        desc: tr("setNoteFormatDesc"),
        render: (s) =>
          s.addDropdown((d) =>
            d
              .addOptions({ ui: tr("setNoteFormatUi"), de: tr("setNoteFormatDe"), en: tr("setNoteFormatEn") })
              .setValue(p.settings.noteFormat)
              .onChange(async (v) => {
                await p.save({ noteFormat: v as NoteLangSetting });
                ctx.refresh();
              }),
          ),
      },
      linesRow(
        ctx,
        tr("setFieldNames"),
        tr("setFieldNamesDesc", { ids: FIELD_IDS.join(", ") }),
        "category: tags",
        "fieldNames",
        (text) => makeNoteFormat(p.noteLang(), text).hints,
      ),
      listNoteRow(ctx, "shoppingList", "setShoppingList", "setShoppingListDesc"),
      linesRow(ctx, tr("setStores"), tr("setStoresDesc"), "Rewe: Mehl, Milch\ndm: Backpapier", "stores", () => []),
      listNoteRow(ctx, "mealPlan", "setMealPlan", "setMealPlanDesc"),
    ],
  };
}
