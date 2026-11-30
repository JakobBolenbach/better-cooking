// Preview of "what is new" (#196): ?neu=1 shows the hint, ?neu=modal also opens the page, ?neu=viele or modalviele adds two more releases
// (a longer page). Seeing it closes the hint, like in the plugin.
import { RELEASES } from "../src/strings/whatsNew";
import { releasesBetween, type Release } from "../src/whatsNew";
import type { WhatsNewHost } from "../src/ui/whatsNew";

const MORE: Release[] = [
  {
    version: "1.3.0",
    en: [
      "Example for the preview: a longer line that wraps onto a second line on a narrow screen, to check the layout of the page.",
      "A second line of the same release.",
    ],
    de: [
      "Beispiel für die Vorschau: eine längere Zeile, die auf einem schmalen Bildschirm umbricht, um das Layout der Seite zu prüfen.",
      "Eine zweite Zeile derselben Version.",
    ],
  },
  { version: "1.2.0", en: ["Example for the preview."], de: ["Beispiel für die Vorschau."] },
];

export function previewNews(mode: string | null, render: () => void): WhatsNewHost | undefined {
  if (!mode) return undefined;
  const version = mode.endsWith("viele") ? "1.3.0" : "1.1.0";
  const all = releasesBetween([...MORE, ...RELEASES], "0.0.0", version);
  let seen = false;
  return {
    version,
    get pending() {
      return seen ? [] : all;
    },
    all,
    request: 0,
    onRequest: () => undefined,
    onSeen: () => {
      seen = true;
      render();
    },
  };
}
