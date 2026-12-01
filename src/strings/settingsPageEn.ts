// English strings of the page "Settings" in the view (#250).
import type { settingsPageDe } from "./settingsPageDe";

export const settingsPageEn: Record<keyof typeof settingsPageDe, string> = {
  settingsTitle: "Settings",
  settingsText: "All options of Better Cooking, sorted by topic. Changes apply at once.",
  settingsGuided: "Change step by step",
  settingsGuidedHint: "Tap an item to change only that. Nothing is saved until you save.",
  settingsTabHint: "All settings are also in the Better Cooking view (menu “Settings”).",
  setInvalid: "This value is not valid, so it was not saved.",
  setOpenOnStartupDesc: "Opens the Better Cooking view every time Obsidian starts.",
  catAi: "AI and import",
  catAiDesc: "How recipes from links, text and posts come in, and which AI helps.",
  catRecipes: "Recipe folder and notes",
  catRecipesDesc: "Where your recipes are kept and how the notes are written.",
  catShopping: "Shopping list and stores",
  catShoppingDesc: "Which note holds the shopping list and which ingredients belong to which store.",
  catPlan: "Meal plan",
  catPlanDesc: "Which note holds the meal plan.",
  catCook: "Cooking mode and timers",
  catCookDesc: "The gong when a timer runs out.",
  catLook: "Look and language",
  catLookDesc: "Language, light or dark, and the colors.",
  catAdvanced: "Advanced",
  catAdvancedDesc: "Start, what is new, and the setup once more.",
};
