// The list "My AIs" of the settings (ADR 0022 decision 3, plan step 3): one row per AI with its name, provider and model, a
// mark for the default and the state of its key on this device; Edit (the AI rows below then show that AI), Set as default,
// Remove (with a confirmation; it also removes the key on this device) and "Add an AI" (at most 5). The tab draws it here
// (`aiListRow`), the page "Settings" of the view with src/ui/aiList.tsx; both read `AiListApi`.
import type { Setting } from "obsidian";
import { aiKeyNeeded, currentPreset, presetName } from "./aiPresets";
import type { AiService } from "./aiService";
import { tr } from "./i18n";
import type { Row, RowContext } from "./settingsRows";
import { settingDesc } from "./settingsSpec";
import { specById } from "./settingsSpecs";

/** One AI as the list shows it. */
export interface AiRow {
  id: string;
  label: string;
  /** Provider and model ("Google Gemini · gemini-flash"), or "Not set up yet". */
  detail: string;
  /** The state of its key on this device, as a short line; "" when nothing needs saying. */
  key: string;
  /** The key is missing or does not fit: the line is a warning. */
  keyWarn: boolean;
  isDefault: boolean;
  editing: boolean;
  /** Other AIs whose key may be copied to this one (same address origin). */
  sources: { id: string; label: string }[];
}

export interface AiListApi {
  rows(): AiRow[];
  canAdd(): boolean;
  add(): Promise<unknown>;
  edit(id: string): void;
  setDefault(id: string): Promise<void>;
  /** False if the secret storage refused to remove the key (nothing else changed then). */
  remove(id: string): Promise<boolean>;
  copyKey(from: string, to: string): boolean;
}

const KEY_LINE = {
  ok: "",
  free: "",
  none: "aiListNoKey",
  foreign: "aiListKeyForeign",
  unconfirmed: "aiListKeyUnconfirmed",
} as const;

/** The list of the plugin's AI service. */
export function aiListApi(svc: AiService): AiListApi {
  return {
    rows: () => {
      const labels = svc.labels();
      const def = svc.defaultId();
      const editing = svc.editingId();
      return svc.profiles().map((x) => {
        const f = svc.flat(x.id);
        const setUp = !!(x.preset || x.endpoint || x.model);
        const state = setUp ? svc.keyState(x.id) : "ok";
        const line = KEY_LINE[state];
        return {
          id: x.id,
          label: labels.get(x.id) ?? x.id,
          detail: setUp
            ? [presetName(currentPreset(f)), x.model].filter(Boolean).join(" · ")
            : tr("aiListNotSetUp"),
          key: line ? tr(line) : "",
          keyWarn: !!line && aiKeyNeeded(f),
          isDefault: x.id === def,
          editing: x.id === editing,
          sources: svc.keySources(x.id).map((id) => ({ id, label: labels.get(id) ?? id })),
        };
      });
    },
    canAdd: () => svc.canAdd(),
    add: () => svc.add(),
    edit: (id) => svc.edit(id),
    setDefault: (id) => svc.setDefault(id),
    remove: (id) => svc.remove(id),
    copyKey: (from, to) => svc.copyKey(from, to),
  };
}

/** The settings tab: the list in the description of one row, "Add an AI" as its button. */
export function aiListRow(ctx: RowContext): Row {
  const api = aiListApi(ctx.plugin.aiService);
  return {
    name: tr(specById("aiList").name),
    desc: settingDesc(specById("aiList"), ctx.store),
    render: (s: Setting) => {
      s.descEl.createDiv({ cls: "bc-ai-liste" }, (list) => {
        for (const r of api.rows()) drawRow(list, r, api, ctx);
      });
      if (api.rows().length > 1) {
        const editing = api.rows().find((r) => r.editing);
        s.descEl.createDiv({ cls: "bc-ai-bearbeitet", text: tr("aiListEditing", { name: editing?.label ?? "" }) });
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
  list.createDiv({ cls: `bc-ai-zeile${r.editing ? " is-editing" : ""}` }, (row) => {
    const text = row.createDiv({ cls: "bc-ai-text" });
    text.createSpan({ cls: "bc-ai-name", text: r.label });
    if (r.isDefault) text.createSpan({ cls: "bc-ai-standard", text: ` · ${tr("aiListDefault")}` });
    text.createDiv({ text: r.detail });
    if (r.key) text.createDiv({ cls: r.keyWarn ? "mod-warning" : "", text: r.key });
    const buttons = row.createDiv({ cls: "bc-ai-knoepfe" });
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
