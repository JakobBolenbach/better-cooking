// The list "My AIs" in Obsidian's settings tab (ADR 0022 plan step 3): the rows in the description of one setting, "Add an
// AI" as its button. The view draws the same list with src/ui/aiList.tsx; both read `AiListApi` (src/settingsAiList.ts).
import type { Setting } from "obsidian";
import { tr } from "./i18n";
import { aiListApi, type AiListApi, type AiRow } from "./settingsAiList";
import type { Row, RowContext } from "./settingsRows";
import { settingDesc } from "./settingsSpec";
import { specById } from "./settingsSpecs";

/** The settings tab: the list in the description of one row, "Add an AI" as its button. */
export function aiListRow(ctx: RowContext): Row {
  const api = aiListApi(ctx.plugin.aiService);
  return {
    name: tr(specById("aiList").name),
    desc: settingDesc(specById("aiList"), ctx.store),
    render: (s: Setting) => {
      s.descEl.createDiv({ cls: "rz-tab-ki-liste" }, (list) => {
        for (const r of api.rows()) drawRow(list, r, api, ctx);
      });
      if (api.rows().length > 1) {
        const editing = api.rows().find((r) => r.editing);
        s.descEl.createDiv({ cls: "rz-tab-ki-bearbeitet", text: tr("aiListEditing", { name: editing?.label ?? "" }) });
      }
      s.addButton((b) =>
        b
          .setButtonText(tr("aiListAdd"))
          .setDisabled(!api.canAdd())
          .setTooltip(api.canAdd() ? "" : tr("aiListLimit"))
          .onClick(async () => {
            await api.add();
            ctx.redraw();
          }),
      );
    },
  };
}

/** One AI in the tab: name, mark, detail and key line, and its buttons. */
function drawRow(list: HTMLElement, r: AiRow, api: AiListApi, ctx: RowContext) {
  list.createDiv({ cls: `rz-tab-ki-zeile${r.editing ? " is-editing" : ""}` }, (row) => {
    const text = row.createDiv({ cls: "rz-tab-ki-text" });
    text.createSpan({ cls: "rz-tab-ki-name", text: r.label });
    if (r.isDefault) text.createSpan({ cls: "rz-tab-ki-standard", text: ` · ${tr("aiListDefault")}` });
    text.createDiv({ text: r.detail });
    if (r.key) text.createDiv({ cls: r.keyWarn ? "mod-warning" : "", text: r.key });
    const buttons = row.createDiv({ cls: "rz-tab-ki-knoepfe" });
    const button = (label: string, run: () => unknown, cta = false) => {
      const b = buttons.createEl("button", { text: label });
      if (cta) b.addClass("mod-cta");
      b.addEventListener("click", () => void Promise.resolve(run()).then(() => ctx.redraw()));
      return b;
    };
    if (!r.editing) button(tr("aiListEdit"), () => api.edit(r.id));
    if (!r.isDefault) button(tr("aiListMakeDefault"), () => api.setDefault(r.id));
    for (const src of r.sources)
      if (r.key) button(tr("aiListUseKey", { name: src.label }), () => api.copyKey(src.id, r.id));
    const remove = buttons.createEl("button", { text: tr("aiListRemove"), cls: "mod-warning" });
    remove.addEventListener("click", () => {
      // A second click confirms: the key on this device goes with it and cannot be recovered.
      if (remove.dataset.confirm !== "1") {
        remove.dataset.confirm = "1";
        remove.setText(tr("aiListRemoveConfirm", { name: r.label }));
        return;
      }
      void api.remove(r.id).then(() => ctx.redraw());
    });
  });
}
