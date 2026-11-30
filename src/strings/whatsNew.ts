// What is new per release (#196): a few lines for users, in English and German, newest release first. The release
// pull request adds the entry for its version (docs/developer-guide.md, "Releases"). A version without an entry (a
// patch release, a release with nothing users see) shows nothing after the update. Lines are plain text, no Markdown.
import type { Release } from "../whatsNew";

export const RELEASES: Release[] = [
  {
    version: "1.1.0",
    en: [
      'A setup guide helps you start: recipe folder, languages, how recipes come in and your first recipe. Run it again any time with the command "Run the setup again".',
      'Your own AI is easier to connect: pick a provider (OpenAI, Anthropic, Google Gemini, Mistral, OpenRouter, Groq, Cohere, Ollama, LM Studio), paste your key and press "Test connection".',
      "Your key is only ever sent to the provider it was saved for.",
      "After an update, a short hint at the top of the overview shows what is new. You can turn it off in the settings.",
    ],
    de: [
      "Ein Einrichtungsassistent hilft beim Start: Rezeptordner, Sprachen, wie Rezepte hinzukommen und dein erstes Rezept. Mit dem Befehl „Einrichtung noch einmal starten“ jederzeit wieder.",
      "Die eigene KI ist leichter anzubinden: Anbieter wählen (OpenAI, Anthropic, Google Gemini, Mistral, OpenRouter, Groq, Cohere, Ollama, LM Studio), Schlüssel einfügen und „Verbindung testen“ drücken.",
      "Dein Schlüssel geht nur an den Anbieter, für den er gespeichert wurde.",
      "Nach einem Update zeigt ein kurzer Hinweis oben in der Übersicht, was neu ist. Abschalten lässt er sich in den Einstellungen.",
    ],
  },
];
