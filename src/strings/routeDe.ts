// German strings of the route and the reference prices on the page "Shopping plan" (#337, ADR 0012 D7, D9); added to src/strings/de.ts by src/i18n.ts.
export const routeDe = {
  shopRouteTitle: "Route",
  shopRouteTotal: "Rundfahrt ca. {km} km, ca. {min}–{max} Min. (Luftlinie × 1,3)",
  shopRouteLeg: "ca. {km} km, ca. {min}–{max} Min.",
  shopRouteBack: "Zurück nach Hause: ca. {km} km, ca. {min}–{max} Min.",
  shopRouteMaps: "Route in Google Maps",
  shopRouteMapsHintPhone:
    "Beim Tippen gehen die Adressen der Läden an Google. Maps startet an deinem Standort, dein Ort wird nicht mitgeschickt.",
  shopRouteMapsHintDesktop: "Beim Tippen gehen die Adressen der Läden und dein Ort (als Startpunkt) an Google.",
  shopRouteCut: "Link mit den ersten {used} von {total} Stationen",
  shopRouteOff:
    "{stores}: keine Position bekannt, nicht auf der Route. Die Fahrt dorthin ist nicht eingerechnet. Leg unter „Läden & Preise“ eine Filiale mit Adresse an.",
  shopRouteOffHand:
    "{stores}: keine Position bekannt, nicht auf der Route. Die Fahrt dorthin ist mit deiner Entfernungsangabe (hin und zurück) eingerechnet.",
  shopPlanMarketNote: "Preise von {market}, die Route führt zu dieser Filiale. Angebote können dort abweichen.",
  shopPlanSearchFailed:
    "{stores}: Suche fehlgeschlagen, hier nicht geplant. Such unter „Läden & Preise“ noch einmal oder trag eine Filiale ein.",
  shopRouteOffMark: "Nicht auf der Route",
  shopPlanBuyAtN: "{n}. Kaufen bei {store}",
  shopRouteMapOpen: "Karte schließen",
  shopRouteMapHint:
    "Ein Tipp auf einen Laden springt zu seiner Liste. Die Route folgt der Reihenfolge des Plans (Luftlinie).",
  shopRefTitle: "Richtpreise (geschätzt)",
  shopRefIntro:
    "Für diese Zutaten hat keine Kette im Plan einen Preis. Der Richtpreis ist der normale Preis einer anderen Kette, nur eine Schätzung und nicht in der Summe des Plans.",
  shopRefPrice: "≈ {sum}",
  shopRefSum: "Richtpreise ca. {sum}",
  shopRefTotal: "Mit Richtpreisen ca. {sum}, davon geschätzt {est}",
  shopRefSource: "Richtpreis ({chain})",
  shopPlanRegularOn: "Normalpreis, Stand {date}",
  shopPlanEmptyPlaceOnly:
    "Dein Ort ist eingetragen, aber noch keine Läden. Such unter „Läden & Preise“ Läden in der Nähe oder trag ein paar Läden ein: Dann kann der Plan vergleichen.",
  shopPlanEmptyNoPlace:
    "Noch keine Läden und kein Ort. Trag unter „Läden & Preise“ ein paar Läden ein oder gib dort deinen Ort an und such Läden in der Nähe: Dann kann der Plan vergleichen.",
} as const;
