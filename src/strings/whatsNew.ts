// What is new per release (#196): a few lines for users, in English and German, newest release first. The release
// pull request adds the entry for its version (docs/developer-guide.md, "Releases"). A version without an entry (a
// patch release, a release with nothing users see) shows nothing after the update. Lines are plain text, no Markdown.
import type { Release } from "../whatsNew";

export const RELEASES: Release[] = [
  {
    version: "1.3.0",
    en: [
      'EDEKA: pick your market in "Where do you shop?", and "Fetch prices" gets the current offers of that market. EDEKA\'s terms of use do not allow automated reading; you decide whether to switch it on.',
      'REWE: pick your market in "Where do you shop?", and "Fetch prices" reads the shelf prices of that market for the items on your list, one search per item. We found no rule on automated reading in REWE\'s terms of use, but REWE has not agreed. You decide whether to switch it on.',
      'Receipts: "Import a receipt" reads the eBon of REWE and Penny and the digital bon of Kaufland (PDF or pasted text) on your device. You check the lines, and the "Purchase history" shows what you spent per month, store and category; regular prices from a receipt can go into your price book.',
      'The shopping plan shows one button per number of stores, each with its total. It no longer prefers a chain because it publishes many prices, and it picks a plan with one more store only if that saves at least 3 € per store (setting "Minimum saving per extra store").',
      'A new vault keeps the plugin\'s notes in one folder, "Better Cooking". The command "Move my notes into Better Cooking" moves the notes of an older vault there and shows every move first.',
      'Loyalty cards are a row in the navigation, and a card can be a QR code: "Read QR code from picture" takes it from a photo or a screenshot.',
    ],
    de: [
      "EDEKA: Wähle unter „Wo kaufst du ein?“ deinen Markt, und „Preise holen“ lädt die aktuellen Angebote dieses Marktes. EDEKAs Nutzungsbedingungen erlauben kein automatisches Auslesen; du entscheidest selbst, ob du es einschaltest.",
      "REWE: Wähle unter „Wo kaufst du ein?“ deinen Markt, und „Preise holen“ liest die Regalpreise dieses Marktes für die Zutaten deiner Liste, eine Suche je Zutat. In REWEs Nutzungsbedingungen haben wir keine Regel zum automatischen Auslesen gefunden, REWE hat aber nicht zugestimmt. Du entscheidest selbst, ob du es einschaltest.",
      "Kassenbons: „Kassenbon importieren“ liest den eBon von REWE und Penny und den digitalen Bon von Kaufland (PDF oder eingefügter Text) auf deinem Gerät. Du prüfst die Zeilen, und der „Einkaufsverlauf“ zeigt, was du je Monat, Laden und Kategorie ausgegeben hast; Normalpreise aus einem Bon können in dein Preisbuch.",
      "Der Einkaufsplan zeigt je Zahl der Läden einen Knopf mit der Summe. Er bevorzugt keine Kette mehr, nur weil sie viele Preise veröffentlicht, und nimmt einen Plan mit einem Laden mehr nur, wenn das je Laden mindestens 3 € spart (Einstellung „Mindestersparnis je weiterem Laden“).",
      "Ein neuer Vault legt die Notizen des Plugins in einen Ordner, „Better Cooking“. Der Befehl „Meine Notizen nach Better Cooking verschieben“ holt die Notizen eines älteren Vaults dorthin und zeigt jede Verschiebung vorher.",
      "Kundenkarten stehen in der Navigation, und eine Karte kann ein QR-Code sein: „QR-Code aus Bild lesen“ übernimmt ihn aus einem Foto oder Screenshot.",
    ],
  },
  {
    version: "1.2.0",
    en: [
      '"What can I cook?": write or dictate what you have in plain sentences. You see which of your recipes fit and what is missing, and your own AI suggests new recipes you can save.',
      'New on the shopping list: under "Where do you shop?" you enter a postcode or town and a radius, and the stores near you (Aldi, Penny, Kaufland, Lidl, Globus, Fristo) become stops of your route, also on a map. "Fetch prices" gets offers and regular prices per chain (also Aldi Süd, Lidl and Fristo), and "Plan" shows where to buy what for the best price, with at most 3 stores, the route in order and a button to open it in Google Maps. Loyalty cards show their barcode full screen.',
      "The plan reaches the amount you need: spoons, cups and pieces are converted, and it picks the cheapest mix of packs (2 x 250 g on offer instead of 1 x 500 g). Items without a price get an estimate.",
      "The plan finds many more of your items in the stores (yeast, flour with a Type, spice powders, egg yolk as eggs, the juice of a lemon as a lemon, Parmesan as Parmigiano Reggiano), shows a close substitute as an estimate, gets reference prices by default and says per chain what it searched.",
      '"Fetch prices" is faster: the chains are asked side by side, and the bar shows for each chain how many requests are done and how many seconds it takes.',
      "Recipes you save from AI ideas get a picture: from your AI if it can draw, else a free photo.",
      "The shopping list is sorted by category, or A to Z and Z to A. Tap a recipe at the top to see only its items.",
      'All settings are now in the view under "Settings", in clear groups, also on the phone.',
      'Recipes whose steps are partly assumptions are marked as "partial"; one tap on "Assumptions are right" confirms them.',
    ],
    de: [
      "„Was koche ich?“: Schreib oder diktier in ganzen Sätzen, was du da hast. Du siehst, welche deiner Rezepte passen und was fehlt, und deine KI schlägt neue Rezepte vor, die du speichern kannst.",
      "Neu auf der Einkaufsliste: Unter „Wo kaufst du ein?“ gibst du PLZ oder Ort und einen Umkreis an, und die Läden in deiner Nähe (Aldi, Penny, Kaufland, Lidl, Globus, Fristo) werden Stationen deiner Route, auch auf einer Karte. „Preise holen“ lädt Angebote und Normalpreise je Kette (auch Aldi Süd, Lidl und Fristo), und „Plan“ zeigt, wo du was am günstigsten kaufst, mit höchstens 3 Läden, der Route in der richtigen Reihenfolge und einem Knopf für Google Maps. Kundenkarten zeigen ihren Barcode im Vollbild.",
      "Der Plan erreicht die Menge, die du brauchst: Löffel, Tassen und Stück werden umgerechnet, und er nimmt die günstigste Mischung aus Packungen (2 × 250 g im Angebot statt 1 × 500 g). Artikel ohne Preis bekommen einen Richtpreis.",
      "Der Plan findet viel mehr deiner Artikel in den Läden (Hefe, Mehl mit Type, Gewürzpulver, Eigelb als Eier, den Saft einer Zitrone als Zitrone, Parmesan als Parmigiano Reggiano), zeigt einen nahen Ersatz als Schätzung, holt Richtpreise ab Werk und sagt je Kette, was er durchsucht hat.",
      "„Preise holen“ ist schneller: Die Ketten werden gleichzeitig abgefragt, und die Leiste zeigt je Kette, wie viele Anfragen erledigt sind und wie viele Sekunden es dauert.",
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
