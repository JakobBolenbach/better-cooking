// The settings row that runs the first-start guide again (#195), part of the settings tab (src/settingsTab.ts).
import { closeSettings } from "./settingsDialog";
import type { Row, RowContext } from "./settingsRows";
import { tr } from "./i18n";

export function setupRow(ctx: RowContext): Row {
  return {
    name: tr("setupSettingsName"),
    desc: tr("setupSettingsDesc"),
    aliases: ["Onboarding", "Setup", "Einrichtung", "Guide"],
    render: (s) =>
      s.addButton((b) =>
        b.setButtonText(tr("setupSettingsButton")).onClick(() => {
          // The settings dialog covers the view: close it first, then open the guide.
          closeSettings(ctx.app);
          void ctx.plugin.open({ setup: true });
        }),
      ),
  };
}
