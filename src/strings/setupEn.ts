// English strings of the first-start guide (#195).
import type { setupDe } from "./setupDe";

export const setupEn: Record<keyof typeof setupDe, string> = {
  setupCommand: "Run the setup again",
  setupSettingsName: "First-start guide",
  setupSettingsDesc:
    "Walks you through the essentials again: language, recipe folder, how imports work and your first recipe. Your settings stay as they are until you change something.",
  setupSettingsButton: "Run the setup again",
  setupTitle: "Set up Better Cooking",
  setupStep: "Step {n} of {of}",
  setupSkipAll: "Skip setup",
  setupSkipStep: "Skip",
  setupDone: "Done",
  setupCurrent: "Current",
  setupLater: "Later",

  setupWelcomeTitle: "Welcome to Better Cooking",
  setupWelcomeText:
    "Better Cooking turns the recipe notes in your vault into a kitchen: browse and search, cook step by step with timers, plan the week and shop from one list. A few quick choices, all of them can be changed later in the settings.",
  setupWelcomeReturning:
    "You already use Better Cooking. This guide shows what you have set up and what else is possible. Nothing changes unless you choose it.",

  setupRecipesTitle: "Your recipes",
  setupRecipesText:
    "Better Cooking reads the notes directly in one folder. Pick the folder where your recipes are, or let it create a new one.",
  setupFolderCountMany: "Your recipe folder: {path}, {n} recipes",
  setupFolderCountOne: "Your recipe folder: {path}, 1 recipe",
  setupFolderCountNone: "Your recipe folder: {path}, no recipes yet",
  setupFolderMissing: "The folder {path} does not exist yet.",
  setupFolderOptionMany: "{path} ({n} recipes)",
  setupFolderOptionOne: "{path} (1 recipe)",
  setupFolderOptionNone: "{path} (empty)",
  setupFolderOptionMissing: "{path} (not created yet)",
  setupFolderTop: "Top level of the vault",
  setupCreateFolder: "Create and use the folder {path}",
  setupFolderFailed: "The folder could not be created.",
  setupNoteLanguageHint:
    "What Better Cooking writes into new notes: field names, headings and status words. It reads both languages either way.",

  setupImportsTitle: "How should recipes be added?",
  setupImportsText: "Pick the way you want to start with. You can change it any time in the settings.",
  setupWayNone: "Without AI",
  setupWayNoneText:
    "Recipe websites that carry recipe data are read by the plugin, captions and pasted text are split by simple rules. Free. Nothing leaves your device except loading the page you paste.",
  setupWayAi: "Your own AI",
  setupWayAiText:
    "Any AI provider with your own key: OpenAI, Anthropic, Gemini, Mistral, a local model and more. You pay the provider or use its free tier. The recipe text is sent to that provider when you import.",
  setupWayProcessor: "Claude or GitHub",
  setupWayProcessorText:
    "A Claude routine or a GitHub Action that you already use. It reads the recipe for you and delivers the note through Git. It needs tokens and a bit of setup, so it is done in the settings.",
  setupWayProcessorGuide: "How to set it up",
  setupWayProcessorSettings: "Open the settings",
  setupSettingsManual: "Open Obsidian's Settings and choose Better Cooking.",
  setupWayKeeps: "Your current setup stays saved, but imports will no longer use it.",

  setupAiTitle: "Your own AI",
  setupAiText:
    "Choose your provider and paste your key. Test sends one tiny request to the provider without saving anything. Nothing is sent or saved before you click.",
  setupAiCurrent: "Set up now: {name}, {key}.",
  setupAiKeySaved: "key saved",
  setupAiKeyNone: "no key yet",
  setupAiKeyNotNeeded: "no key needed",
  setupAiOwnServer: "You set up your own server in the settings.",
  setupAiNotReady: "The key or the model is still missing. Enter it and test, or choose Later.",
  setupAiNotReadyAlone: "The key or the model is still missing. Enter it and test, or go back.",
  setupAiUse: "Use this AI",
  setupAiKeepsWay: "Later and Back save nothing; your current way of importing stays as it is.",

  setupAiBackKeeps: "Back saves nothing. Your way of importing stays as it is.",

  setupFirstTitle: "Your first recipe",
  setupFirstText: "Bring a recipe into your vault now, or look around first.",
  setupFirstHaveMany: "You already have {n} recipes.",
  setupFirstHaveOne: "You already have 1 recipe.",
  setupFirstImportTitle: "A recipe from the web",
  setupFirstExampleTitle: "See what a recipe looks like",
  setupFirstLookTitle: "Look around first",
  setupFirstLookText: 'You can add recipes any time with "Fetch recipe" in the sidebar.',
  setupFirstImport: "Paste a link",
  setupFirstImportText: "Opens the normal import: paste a recipe link or text.",
  setupFirstExample: "Add an example recipe",
  setupFirstExampleText:
    "Creates a small tomato soup in your recipe folder, so you see what a recipe looks like. You can delete it any time.",
  setupFirstEmpty: "Start with an empty folder",
  setupFirstOwn: "Go to my recipes",
  setupExampleAdded: "Example recipe added: {title}",
  setupExampleFailed: "The example recipe could not be created: {error}",

  setupDoneTitle: "All set",
  setupDoneText: "Better Cooking is ready. Everything you chose here can be changed later in the settings.",
  setupDoneOpenExample: "Open the example recipe",
  setupFindTitle: "Where to find what",
  setupFindShopping: "Shopping list: the cart in the sidebar. You add the ingredients from a recipe's page.",
  setupFindPlan: "Meal plan: the calendar in the sidebar.",
  setupFindTimers: "Timers: in cooking mode tap a time in a step. They keep running in the bubble.",
  setupFindSettings:
    'Settings: Settings → Better Cooking. The row "Setup" in the sidebar (on a phone in the menu) and the command "Run the setup again" bring this page back.',
  setupFindGuide: "Read the user guide",

  setupChangeTitle: "Setup",
  setupChangeText: "Tap an item to change only that. Nothing is saved until you save.",
  setupChangeAi: "Change AI",
  setupChangeImports: "Change how recipes come in",
  setupChangeFolder: "Change recipe folder",
  setupChangeWholeLine: "All steps, one after the other",
  setupChangeAiNone: "No own AI set up",
  setupChangeSaved: "Saved.",
  setupSave: "Save",
};
