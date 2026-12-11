// The settings tab of Better Cooking. The rows come from the one definition of the settings (src/settingsSpec.ts, shared with
// the page "Settings" of the view) and are declared once (getSettingDefinitions, Obsidian 1.13+, so they
// appear in Obsidian's settings search) and rendered by the same functions on older versions (display).
import { App as ObsidianApp, PluginSettingTab, requireApiVersion, Setting, type SettingDefinitionItem } from "obsidian";
import type BetterCookingPlugin from "./main";
import type { Group, RowContext } from "./settingsRows";
import { definitionRender } from "./settingsDefinition";
import { specGroups } from "./settingsTabRows";
import { pluginStore } from "./settingsStorePlugin";

export class BetterCookingSettingTab extends PluginSettingTab {
  /** Functions that bring descriptions up to date after a change in another row. */
  private refreshers: (() => void)[] = [];

  private ctx: RowContext;

  constructor(app: ObsidianApp, plugin: BetterCookingPlugin) {
    super(app, plugin);
    this.containerEl.addEventListener("focusout", (e) => {
      if (this.redrawPending && !BetterCookingSettingTab.isField(e.relatedTarget)) this.redrawAfterExternalChange();
    });
    this.ctx = {
      app,
      plugin,
      store: pluginStore(plugin),
      refresh: () => this.refresh(),
      onRefresh: (f) => this.refreshers.push(f),
      redraw: () => {
        if (requireApiVersion("1.13.0")) this.update();
        this.display();
      },
    };
  }

  /** The tab is left: the AI rows edit the default AI again next time (the choice of an AI in the list does not outlast it). */
  hide() {
    this.ctx.plugin.aiService.stopEditing();
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    this.refreshers = [];
    return this.groups().map((g) => ({
      type: "group" as const,
      heading: g.heading,
      items: [
        ...(g.intro ? [{ name: "", desc: g.intro, searchable: false }] : []),
        ...g.rows.map((r) => ({
          name: r.name,
          desc: r.desc,
          aliases: r.aliases,
          visible: r.visible,
          render: definitionRender(r),
        })),
      ],
    }));
  }

  /** Obsidian before 1.13: render the same rows imperatively. */
  display() {
    const el = this.containerEl;
    el.empty();
    this.refreshers = [];
    for (const g of this.groups()) {
      if (g.heading) new Setting(el).setName(g.heading).setHeading();
      if (g.intro) el.createEl("p", { cls: "setting-item-description", text: g.intro });
      for (const r of g.rows) {
        if (r.visible && !r.visible()) continue;
        const s = new Setting(el).setName(r.name);
        if (r.desc) s.setDesc(r.desc);
        r.render(s);
      }
    }
  }

  /** The settings changed on another device (#90) while a text field was being edited: draw the tab again afterwards. */
  private redrawPending = false;

  private static isField(el: unknown): boolean {
    return (
      el instanceof Element &&
      (el.instanceOf(HTMLInputElement) || el.instanceOf(HTMLTextAreaElement) || el.instanceOf(HTMLSelectElement))
    );
  }

  /** data.json changed on another device (#90): draw the open tab again, unless a field is being edited (then at `focusout`). */
  redrawAfterExternalChange() {
    if (!this.containerEl.isShown()) return;
    const a = activeDocument.activeElement;
    if (a && this.containerEl.contains(a) && BetterCookingSettingTab.isField(a)) {
      this.redrawPending = true;
      return;
    }
    this.redrawPending = false;
    if (requireApiVersion("1.13.0")) this.update();
    this.display();
  }

  private refresh() {
    for (const f of this.refreshers) f();
  }

  private groups(): Group[] {
    return specGroups(this.ctx);
  }
}
