// German strings of the stores map (#320); added to src/strings/de.ts by src/i18n.ts. The map is not shown on a page yet.
export const mapDe = {
  mapRadius: "ca. {min}–{max} Min. mit dem Auto",
  mapShow: "Karte zeigen",
  mapShowHint:
    "Die Karte lädt die Kartenkacheln von OpenStreetMap (tile.openstreetmap.org). Dorthin gehen deine IP-Adresse und der Kartenausschnitt, den du ansiehst. Erst wenn du die Karte zeigst, wird etwas geladen.",
  mapLabel: "Karte der Läden",
  mapZoomIn: "Vergrößern",
  mapZoomOut: "Verkleinern",
  mapAttribution: "© OpenStreetMap",
  mapAttributionLabel: "Kartendaten von OpenStreetMap, Urheberrecht und Lizenz",
  mapHome: "Zuhause",
  mapBlocked:
    "OpenStreetMap liefert die Kacheln gerade nicht aus (Zugriff gesperrt). Die Läden stehen in der Liste darunter.",
  mapNoTiles: "Die Kartenkacheln konnten nicht geladen werden. Die Läden stehen in der Liste darunter.",
  mapEmpty:
    "Für die Läden ist noch keine Position bekannt, deshalb gibt es auf der Karte nichts zu zeigen. Sie stehen in der Liste darunter.",
  mapListTitle: "Läden auf der Karte",
  mapUse: "Für die Route nutzen",
  mapUsed: "wird genutzt",
  mapUnused: "wird nicht genutzt",
  mapStopLabel: "{name}, {state}. Tippen zum Umschalten.",
  mapStopLabelJump: "{name}, {state}. Tippen springt zum Laden in der Liste.",
  mapRouteStop: "Station {n}",
} as const;
