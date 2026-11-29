// What is new per release (#196): a few lines for users, in English and German, newest release first. The release
// pull request adds the entry for its version (docs/developer-guide.md, "Releases"). A version without an entry (a
// patch release, a release with nothing users see) shows nothing after the update. Lines are plain text, no Markdown.
import type { Release } from "../whatsNew";

export const RELEASES: Release[] = [
  {
    version: "1.1.0",
    en: [
      "After an update, Better Cooking now shows what is new, once, in a short hint at the top of the overview.",
      'You can turn this off in the settings, and open the list at any time with the command "Show what\'s new".',
    ],
    de: [
      "Nach einem Update zeigt Better Cooking jetzt einmal in einem kurzen Hinweis oben in der Übersicht, was neu ist.",
      "In den Einstellungen lässt sich das abschalten; die Liste öffnest du jederzeit mit dem Befehl „Neuigkeiten anzeigen“.",
    ],
  },
];
