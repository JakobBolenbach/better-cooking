// German strings of the dialog for what a fresh reading changes (#176): summary, choice per part, before and after.

export const reviewDe = {
  reviewSummaryBy: "{name} hat verbessert: {parts}.",
  reviewSummaryImprove: "Die verbesserte Fassung ändert: {parts}.",
  reviewSummaryRead: "Neu gelesen: {parts}.",
  reviewSummaryFeedback: "Mit deinem Hinweis neu gelesen: {parts}.",
  reviewOnlyState: "Am Text des Rezepts ändert sich nichts, nur der Importstatus.",
  reviewPartImage: "Titelbild",
  reviewPartTimeline: "Ablauf-Grafik",
  reviewBackup:
    "Die aktuelle Fassung wird gesichert, du kannst rückgängig machen: direkt danach mit „Rückgängig“, später über die Sicherung im Ordner Vorversionen.",
  reviewUnknown:
    "Bei diesem Rezept lässt sich nicht erkennen, was du selbst bearbeitet hast. Darum ist alles ausgewählt. Die aktuelle Fassung wird gesichert. „Rückgängig“ holt sie direkt danach zurück, später geht es über die Sicherung im Ordner Vorversionen.",
  reviewMineKept: "Von dir bearbeitet, bleibt: {parts}.",
  reviewChoose: "Teile auswählen",
  reviewChooseHint: "Von den Teilen hier wird nur Angehaktes übernommen.",
  reviewChooseLegend: "Diese Teile übernehmen",
  reviewMineTag: "von dir bearbeitet",
  reviewMineKeptTag: "bleibt",
  reviewKeptTag: "behalten",
  reviewMineReplacedTag: "wird ersetzt",
  reviewLook: "Vorher und nachher: {part}",
  reviewAlways: "Wird immer mitgeschrieben: {parts}.",
  reviewPartState: "Importstatus",
  reviewStepItems: "Die Zutatenzeilen unter den Schritten ändern sich oder entfallen.",
  improveCoverHint: "Das Titelbild der Verbesserung wird nur übernommen, wenn das Rezept noch keins hat.",
  reviewBefore: "Vorher",
  reviewAfter: "Nachher",
  reviewEmpty: "nichts",
  reviewNoneChosen: "Es ist nichts ausgewählt. Hake mindestens einen Teil an.",
  reviewLater: "Später",
  reviewDiscard: "Verbesserung verwerfen",
} as const;
