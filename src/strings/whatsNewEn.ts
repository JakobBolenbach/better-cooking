// English strings of the "what is new" hint and page (#196).
import type { whatsNewDe } from "./whatsNewDe";

export const whatsNewEn: Record<keyof typeof whatsNewDe, string> = {
  whatsNewBanner: "Better Cooking {version}: what's new",
  whatsNewShow: "Show",
  whatsNewDismiss: "Dismiss hint",
  whatsNewTitle: "What's new in Better Cooking",
  whatsNewVersion: "Version {version}",
  whatsNewEmpty: "There is no news for this version yet. All changes are in the changelog.",
  whatsNewChangelog: "Changelog on GitHub",
  whatsNewCommand: "Show what's new",
  whatsNewRow: "What's new",
  briefWhatsNewShow: "Read the news of every version again.",
  whatsNewLine: "Better Cooking {version} · What's new",
  setWhatsNew: "Show what's new after updates",
  setWhatsNewDesc:
    'Shows a hint in the overview once after an update. The setting applies to all devices, the seen version is kept per device. The button "Show what\'s new" in the settings and the command always work.',
};
