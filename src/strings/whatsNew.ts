// What is new per release (#196): a few lines for users, in English and German, newest release first. The release
// pull request adds the entry for its version (docs/developer-guide.md, "Releases"). A version without an entry (a
// patch release, a release with nothing users see) shows nothing after the update. Lines are plain text, no Markdown.
import type { Release } from "../whatsNew";

export const RELEASES: Release[] = [
  {
    version: "1.4.0",
    en: [
      'More than one AI: Settings → AI and import has a list "My AIs" with up to five AIs, for example Gemini and Anthropic or two models of one provider, each with its own key. One of them is your default. Your AI from before stays as it is, with its key.',
      'Choose the AI where you use it: with more than one AI, "with: …" stands beside the button of each AI action (import, translation, "What can I cook?", "Fetch again", feedback and receipt pictures). Only the AI you choose gets the data, and the choice is remembered on this device.',
      "For a receipt picture only AIs that can read pictures are offered.",
      "Duplicate an AI to add a second model of the same provider: the copy takes the key along, you only change the model.",
      "Several receipts at once: choose or drop several PDFs or pictures, send all pictures to your AI with one click, and check the receipts one after the other. While your AI reads them you can look at other pages; the run goes on.",
      "Purchase history: under Items, search an item and see what you paid for it over time, per kg, litre or piece, with offers marked.",
      '"What can I cook?" has one AI button: "Suggest recipes" sends what you wrote, your AI reads the ingredients from it and suggests dishes in one go. The ideas stay while you change the text. A chip you take away also leaves the text; it is listed under "Removed", where one tap brings it back. Without AI, words like "außerdem" separate two ingredients even without a comma.',
    ],
    de: [
      "Mehrere KIs: Unter Einstellungen → KI und Import steht die Liste „Meine KIs“ mit bis zu fünf KIs, zum Beispiel Gemini und Anthropic oder zwei Modelle eines Anbieters, jede mit eigenem Schlüssel. Eine davon ist deine Standard-KI. Deine bisherige KI bleibt, wie sie ist, mit ihrem Schlüssel.",
      "Die KI dort wählen, wo du sie nutzt: Mit mehreren KIs steht „mit: …“ neben dem Knopf jeder KI-Aktion (Import, Übersetzung, „Was koche ich?“, „Erneut holen“, Feedback und Kassenbon-Bilder). Nur die gewählte KI bekommt die Daten, und die Wahl merkt sich dieses Gerät.",
      "Für ein Bild eines Kassenbons stehen nur KIs zur Wahl, die Bilder lesen können.",
      "Eine KI duplizieren, um ein zweites Modell desselben Anbieters anzulegen: Die Kopie nimmt den Schlüssel mit, du änderst nur das Modell.",
      "Mehrere Kassenbons auf einmal: Wähle oder zieh mehrere PDFs oder Bilder herein, schick alle Bilder mit einem Klick an deine KI und prüfe die Bons nacheinander. Während deine KI liest, kannst du andere Seiten ansehen; der Lauf geht weiter.",
      "Kaufverlauf: Unter „Artikel“ suchst du einen Artikel und siehst, was du über die Zeit dafür bezahlt hast, je kg, Liter oder Stück, Angebote markiert.",
      "„Was koche ich?“ hat einen KI-Knopf: „Rezepte vorschlagen“ schickt, was du geschrieben hast; deine KI liest daraus die Zutaten und schlägt in einem Schritt Gerichte vor. Die Ideen bleiben, während du den Text änderst. Eine Zutat, die du per × entfernst, verschwindet auch aus dem Text; sie steht dann unter „Entfernt“, ein Tipp holt sie zurück. Ohne KI trennen Wörter wie „außerdem“ zwei Zutaten auch ohne Komma.",
    ],
  },
  {
    version: "1.3.0",
    en: [
      'Receipts: "Import a receipt" reads the receipt of any store from a PDF or pasted text on your device, and a photo or screenshot with your own AI. On a computer you can also drag the file onto the page or paste a screenshot; on a phone "Paste picture" takes a copied screenshot. You check the lines, and the "Purchase history", right from the shopping list, lists your receipts and shows what you spent per month, store and category.',
      '"What can I cook?": write or dictate what you have in plain sentences. You see which of your recipes fit and what is missing, and your own AI suggests new recipes you can save.',
      "Recipes you save from AI ideas get a picture: from your AI if it can draw, else a free photo.",
      "The shopping list is sorted by category, or A to Z and Z to A. Tap a recipe at the top to see only its items.",
      'All settings are now in the view under "Settings", in clear groups, also on the phone.',
      'Recipes whose steps are partly assumptions are marked as "partial"; one tap on "Assumptions are right" confirms them.',
      'A new vault keeps the plugin\'s notes in one folder, "Better Cooking". The command "Move my notes into Better Cooking" moves the notes of an older vault there and shows every move first.',
      'Loyalty cards are a row in the navigation and show their barcode full screen, and a card can be a QR code: "Read QR code from picture" takes it from a photo or a screenshot.',
      "The price comparison with a shopping plan is experimental. You can switch it on under Settings → Shopping list and stores.",
    ],
    de: [
      "Kassenbons: „Kassenbon importieren“ liest den Bon jedes Ladens aus einem PDF oder eingefügtem Text auf deinem Gerät, und ein Foto oder einen Screenshot mit deiner eigenen KI. Am Computer kannst du die Datei auch auf die Seite ziehen oder einen Screenshot einfügen; am Handy übernimmt „Bild einfügen“ einen kopierten Screenshot. Du prüfst die Zeilen. Den „Einkaufsverlauf“ erreichst du direkt von der Einkaufsliste: Er listet deine Bons und zeigt, was du je Monat, Laden und Kategorie ausgegeben hast.",
      "„Was koche ich?“: Schreib oder diktier in ganzen Sätzen, was du da hast. Du siehst, welche deiner Rezepte passen und was fehlt, und deine KI schlägt neue Rezepte vor, die du speichern kannst.",
      "Rezepte, die du aus KI-Ideen speicherst, bekommen ein Bild: von deiner KI, wenn sie zeichnen kann, sonst ein freies Foto.",
      "Die Einkaufsliste ist nach Kategorie sortiert, oder von A bis Z und Z bis A. Ein Tipp auf ein Rezept oben zeigt nur dessen Zutaten.",
      "Alle Einstellungen stehen jetzt in der Ansicht unter „Einstellungen“, in klaren Gruppen, auch am Handy.",
      "Rezepte, deren Schritte zum Teil Annahmen sind, gelten als „teilweise“; ein Tipp auf „Annahmen stimmen“ bestätigt sie.",
      "Ein neuer Vault legt die Notizen des Plugins in einen Ordner, „Better Cooking“. Der Befehl „Meine Notizen nach Better Cooking verschieben“ holt die Notizen eines älteren Vaults dorthin und zeigt jede Verschiebung vorher.",
      "Kundenkarten stehen in der Navigation und zeigen ihren Barcode im Vollbild, und eine Karte kann ein QR-Code sein: „QR-Code aus Bild lesen“ übernimmt ihn aus einem Foto oder Screenshot.",
      "Der Preisvergleich mit Einkaufsplan ist experimentell und lässt sich unter Einstellungen → Einkaufsliste und Läden einschalten.",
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
