// The list "My AIs" in Obsidian's settings tab (ADR 0022 plan step 3): the rows in the description of one setting, "Add an
// AI" as its button. The view draws the same list with src/ui/aiList.tsx; both read `AiListApi` (src/settingsAiList.ts).
// The tab is drawn anew after each change, so the focus is set again as in the view: after "Set as default" on the row of
// that AI, after "Remove" on "Add an AI". "Remove" opens a visible question under the row (sentence, "Remove … with its key",
// "Cancel"); Escape and "Cancel" close it and return the focus to "Remove".
import type { Setting } from "obsidian";
import { tr } from "./i18n";
import { drawAsk } from "./settingsAsk";
import { removeAsk, type AiListApi, type AiRow } from "./settingsAiList";
import type { Row, RowContext } from "./settingsRows";
import { settingDesc } from "./settingsSpec";
import { specById } from "./settingsSpecs";

/** Focuses an element once the tab is drawn again. */
function focusLater(selector: string) {
  window.setTimeout(() => activeDocument.querySelector<HTMLElement>(selector)?.focus(), 0);
}

/** The settings tab: the list in the description of one row, "Add an AI" as its button. */
export function aiListRow(ctx: RowContext): Row {
  const api = ctx.store.aiList?.();
  return {
    name: tr(specById("aiList").name),
    desc: settingDesc(specById("aiList"), ctx.store),
    render: (s: Setting) => {
      if (!api) return;
      s.descEl.createDiv({ cls: "rz-tab-ki-liste" }, (list) => {
        for (const r of api.rows()) drawRow(list, r, api, ctx);
      });
      if (api.rows().length > 1) {
        const editing = api.rows().find((r) => r.editing);
        s.descEl.createDiv({ cls: "rz-tab-ki-bearbeitet", text: tr("aiListEditing", { name: editing?.label ?? "" }) });
      }
      s.addButton((b) => {
        b.setButtonText(tr("aiListAdd"))
          .setDisabled(!api.canAdd())
          .setTooltip(api.canAdd() ? "" : tr("aiListLimit"))
          .onClick(async () => {
            await api.add();
            ctx.redraw();
          });
        b.buttonEl.dataset.kiAdd = "";
      });
    },
  };
}

/** One AI in the tab: name, mark, detail and key line, and its buttons. */
function drawRow(list: HTMLElement, r: AiRow, api: AiListApi, ctx: RowContext) {
  list.createDiv({ cls: `rz-tab-ki-zeile${r.editing ? " is-editing" : ""}`, attr: { "data-ki": r.id } }, (row) => {
    const text = row.createDiv({ cls: "rz-tab-ki-text" });
    text.createSpan({ cls: "rz-tab-ki-name", text: r.label });
    if (r.isDefault) text.createSpan({ cls: "rz-tab-ki-standard", text: ` · ${tr("aiListDefault")}` });
    text.createDiv({ text: r.detail });
    if (r.key) text.createDiv({ cls: r.keyWarn ? "mod-warning" : "", text: r.key });
    const buttons = row.createDiv({ cls: "rz-tab-ki-knoepfe" });
    // `after`: where the focus goes once the tab is drawn again; a function gets the result (the id of a new AI).
    const button = (
      label: string,
      run: () => unknown,
      after?: string | ((done: unknown) => string | undefined),
      aria?: string,
    ) => {
      const b = buttons.createEl("button", { text: label, attr: aria ? { "aria-label": aria } : {} });
      b.addEventListener(
        "click",
        () =>
          void Promise.resolve(run()).then((ok) => {
            ctx.redraw();
            const target = typeof after === "function" ? after(ok) : after;
            if (target && ok !== false) focusLater(target);
          }),
      );
      return b;
    };
    if (!r.editing) button(tr("aiListEdit"), () => api.edit(r.id));
    if (api.canAdd())
      button(
        tr("aiListDuplicate"),
        () => api.duplicate(r.id),
        (id) => (typeof id === "string" ? `[data-ki="${id}"] button` : undefined),
        `${tr("aiListDuplicate")}: ${r.label}`,
      );
    // The default keeps the place of "Set as default" as a disabled "Default", so the buttons of every row line up (#592).
    if (r.isDefault) buttons.createEl("button", { text: tr("aiListDefault"), attr: { disabled: "" } });
    else button(tr("aiListMakeDefault"), () => api.setDefault(r.id), `[data-ki="${r.id}"] button`);
    for (const src of r.sources) button(tr("aiListUseKey", { name: src.label }), () => api.copyKey(src.id, r.id));
    const remove = buttons.createEl("button", {
      text: tr("aiListRemove"),
      cls: "mod-warning",
      attr: { "aria-label": `${tr("aiListRemove")}: ${r.label}`, "aria-expanded": "false", "data-ki-bin": r.id },
    });
    // The first click opens the question under the row (one per list); the key on this device goes with the AI and cannot
    // be recovered, so the second step is its own button.
    remove.addEventListener("click", () => {
      for (const open of Array.from(list.querySelectorAll(".rz-tab-ki-frage"))) open.remove();
      for (const bin of Array.from(list.querySelectorAll("[data-ki-bin]"))) bin.setAttribute("aria-expanded", "false");
      remove.setAttribute("aria-expanded", "true");
      const ask = removeAsk(r);
      drawAsk(row, {
        text: ask.text,
        confirm: ask.confirm,
        onClose: () => {
          remove.setAttribute("aria-expanded", "false");
          remove.focus();
        },
        onConfirm: () =>
          api.remove(r.id).then((ok) => {
            ctx.redraw();
            focusLater(ok ? "[data-ki-add]" : `[data-ki-bin="${r.id}"]`);
          }),
      });
    });
  });
}
