// The example recipe of the first-start guide (#195): a short, self-written recipe in the language of the notes, so a
// new user sees what a recipe looks like. It goes through the same note writer as an import (`recipeNote`), so it
// carries the plugin's fields, sections and the fingerprint like any other note. Pure, tests in tests/exampleRecipe.test.ts.
import type { NoteLang } from "./noteFormat";
import type { SchemaRecipe } from "./schemaorg";

const EXAMPLES: Record<NoteLang, SchemaRecipe> = {
  en: {
    title: "Simple Tomato Soup",
    description: "Example recipe from the setup guide. Change it, cook it or delete it whenever you like.",
    category: "Soup",
    result: "4 servings",
    timeActive: 15,
    timeTotal: 40,
    ingredients: [
      "1 onion",
      "2 cloves garlic",
      "2 tbsp olive oil",
      "800 g canned tomatoes",
      "500 ml vegetable stock",
      "1 tsp sugar",
      "Salt",
      "Pepper",
      "100 ml cream (optional)",
    ],
    steps: [
      { title: "Chop", text: "Chop the onion and the garlic finely.", ingredients: ["onion", "garlic"] },
      {
        title: "Sweat",
        text: "Warm the olive oil in a pot and cook the onion and garlic for 5 minutes over medium heat until soft.",
        ingredients: ["olive oil", "onion", "garlic"],
      },
      {
        title: "Simmer",
        text: "Add the tomatoes, the stock and the sugar and simmer for 20 minutes.",
        ingredients: ["canned tomatoes", "vegetable stock", "sugar"],
      },
      {
        title: "Blend",
        text: "Blend the soup until smooth, season with salt and pepper and stir in the cream if you like.",
        ingredients: ["salt", "pepper", "cream"],
      },
    ],
    images: [],
    tips: ["Serve it with toasted bread and a few basil leaves.", "It tastes even better the next day."],
  },
  de: {
    title: "Einfache Tomatensuppe",
    description: "Beispielrezept aus der Einrichtung. Ändere es, koche es oder lösche es, wann du magst.",
    category: "Suppe",
    result: "4 Portionen",
    timeActive: 15,
    timeTotal: 40,
    ingredients: [
      "1 Zwiebel",
      "2 Zehen Knoblauch",
      "2 EL Olivenöl",
      "800 g Tomaten aus der Dose",
      "500 ml Gemüsebrühe",
      "1 TL Zucker",
      "Salz",
      "Pfeffer",
      "100 ml Sahne (nach Wunsch)",
    ],
    steps: [
      { title: "Schneiden", text: "Zwiebel und Knoblauch fein hacken.", ingredients: ["Zwiebel", "Knoblauch"] },
      {
        title: "Andünsten",
        text: "Das Olivenöl im Topf erhitzen und Zwiebel und Knoblauch 5 Minuten bei mittlerer Hitze weich dünsten.",
        ingredients: ["Olivenöl", "Zwiebel", "Knoblauch"],
      },
      {
        title: "Köcheln",
        text: "Tomaten, Brühe und Zucker dazugeben und 20 Minuten köcheln lassen.",
        ingredients: ["Tomaten aus der Dose", "Gemüsebrühe", "Zucker"],
      },
      {
        title: "Pürieren",
        text: "Die Suppe fein pürieren, mit Salz und Pfeffer abschmecken und nach Wunsch die Sahne unterrühren.",
        ingredients: ["Salz", "Pfeffer", "Sahne"],
      },
    ],
    images: [],
    tips: ["Dazu passen geröstetes Brot und ein paar Basilikumblätter.", "Am nächsten Tag schmeckt sie noch besser."],
  },
};

/** The example recipe in the language of the notes. */
export const exampleRecipe = (lang: NoteLang): SchemaRecipe => EXAMPLES[lang];
