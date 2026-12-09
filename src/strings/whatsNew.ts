// What is new per release (#196): a few lines for users, in English and German, newest release first. The release
// pull request adds the entry for its version (docs/developer-guide.md, "Releases"). A version without an entry (a
// patch release, a release with nothing users see) shows nothing after the update. Lines are plain text, no Markdown.
import type { Release } from "../whatsNew";

export const RELEASES: Release[] = [
  {
    version: "1.3.0",
    en: [
      'Receipts: "Import a receipt" reads the receipt of any store from a PDF or pasted text on your device, and a photo or screenshot with your own AI. On a computer you can also drag the file onto the page or paste a screenshot; on a phone "Paste picture" takes a copied screenshot, or you long-press the paste field and choose Paste. You check the lines, and the "Purchase history", right from the shopping list, lists your receipts and shows what you spent per month, store and category.',
      'A new vault keeps the plugin\'s notes in one folder, "Better Cooking". The command "Move my notes into Better Cooking" moves the notes of an older vault there and shows every move first.',
      'Loyalty cards are a row in the navigation and show their barcode full screen, and a card can be a QR code: "Read QR code from picture" takes it from a photo or a screenshot.',
      "The price comparison with a shopping plan is experimental. You can switch it on under Settings → Shopping list and stores.",
    ],
    de: [
      "Kassenbons: „Kassenbon importieren“ liest den Bon jedes Ladens aus einem PDF oder eingefügtem Text auf deinem Gerät, und ein Foto oder einen Screenshot mit deiner eigenen KI. Am Computer kannst du die Datei auch auf die Seite ziehen oder einen Screenshot einfügen; am Handy übernimmt „Bild einfügen“ einen kopierten Screenshot, oder du tippst lange auf das Einfügefeld und wählst Einfügen. Du prüfst die Zeilen. Den „Einkaufsverlauf“ erreichst du direkt von der Einkaufsliste: Er listet deine Bons und zeigt, was du je Monat, Laden und Kategorie ausgegeben hast.",
      "Ein neuer Vault legt die Notizen des Plugins in einen Ordner, „Better Cooking“. Der Befehl „Meine Notizen nach Better Cooking verschieben“ holt die Notizen eines älteren Vaults dorthin und zeigt jede Verschiebung vorher.",
      "Kundenkarten stehen in der Navigation und zeigen ihren Barcode im Vollbild, und eine Karte kann ein QR-Code sein: „QR-Code aus Bild lesen“ übernimmt ihn aus einem Foto oder Screenshot.",
      "Der Preisvergleich mit Einkaufsplan ist experimentell und lässt sich unter Einstellungen → Einkaufsliste und Läden einschalten.",
    ],
  },
  {
    version: "1.2.0",
    en: [
      '"What can I cook?": write or dictate what you have in plain sentences. You see which of your recipes fit and what is missing, and your own AI suggests new recipes you can save.',
      "Recipes you save from AI ideas get a picture: from your AI if it can draw, else a free photo.",
      "The shopping list is sorted by category, or A to Z and Z to A. Tap a recipe at the top to see only its items.",
      'All settings are now in the view under "Settings", in clear groups, also on the phone.',
      'Recipes whose steps are partly assumptions are marked as "partial"; one tap on "Assumptions are right" confirms them.',
    ],
    de: [
      "„Was koche ich?“: Schreib oder diktier in ganzen Sätzen, was du da hast. Du siehst, welche deiner Rezepte passen und was fehlt, und deine KI schlägt neue Rezepte vor, die du speichern kannst.",
      "Rezepte, die du aus KI-Ideen speicherst, bekommen ein Bild: von deiner KI, wenn sie zeichnen kann, sonst ein freies Foto.",
      "Die Einkaufsliste ist nach Kategorie sortiert, oder von A bis Z und Z bis A. Ein Tipp auf ein Rezept oben zeigt nur dessen Zutaten.",
      "Alle Einstellungen stehen jetzt in der Ansicht unter „Einstellungen“, in klaren Gruppen, auch am Handy.",
      "Rezepte, deren Schritte zum Teil Annahmen sind, gelten als „teilweise“; ein Tipp auf „Annahmen stimmen“ bestätigt sie.",
    ],
  },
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
