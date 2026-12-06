// English interface strings of the command "Move my notes into Better Cooking" (ADR 0015): every key of the German ones, checked by the type.
import type { moveDe } from "./moveDe";

export const moveEn: Record<keyof typeof moveDe, string> = {
  moveCommand: "Move my notes into Better Cooking",
  moveTitle: "Move notes into Better Cooking",
  moveIntro:
    "The plugin moves these notes into the folder “Better Cooking”. Nothing is deleted and nothing is overwritten. The preview shows every move first.",
  moveNothing: "Nothing to move: your notes already lie in “Better Cooking” or are not there.",
  moveKindShoppingList: "Shopping list",
  moveKindMealPlan: "Meal plan",
  moveKindStoresNote: "Stores note",
  moveKindCardsNote: "Loyalty cards note",
  moveKindPrices: "Folder with the fetched prices",
  moveKindRecipes: "Recipe folder",
  moveKindReceipts: "Receipts",
  moveLine: "{kind}: “{from}” to “{to}” ({links})",
  moveReceiptsLine:
    "Receipts: {n} notes and {o} originals from “{from}” to “{to}” ({links}). The setting “Receipts folder” then names the new folder.",
  moveReceiptsBlocked:
    "{n} receipts stay where they are: a file with the target name is already there. Then the receipts folder setting is not changed, so nothing points at a place they did not reach.",
  moveLinksOne: "1 link",
  moveLinksMany: "{n} links",
  moveCollisionExists: "A file or folder is already there. It is not overwritten, this move is left out.",
  moveCollisionCase: "A name that differs only in case is already there. This move is left out.",
  moveCollisionTwice: "Two moves would have the same target. This one is left out.",
  moveCollisionPair:
    "The Stores note and the prices folder belong together: one of them is blocked, so both stay where they are.",
  moveLinksOn: "Obsidian is set to update links when files move.",
  moveLinksOff:
    "Obsidian updates links on a move only if the setting “Automatically update internal links” is on. It is off now: links to moved notes may point nowhere.",
  moveWarnHead: "The plugin cannot see what lies outside. Please check:",
  moveWarnProcessor: "A setup of your processor (Claude, GitHub) that names the old recipe folder.",
  moveWarnQueries: "Queries (Dataview, Bases), bookmarks and other plugins that use the old paths.",
  moveWarnDevices: "Other devices: update the plugin there first. The settings do not reach every device.",
  moveGo: "Move",
  moveCancel: "Cancel",
  moveDone: "{n} moved.",
  moveFailed: "Move stopped at “{path}”: {error}. Run the command again, it continues.",
  moveUnfinished: "A move of your notes is unfinished. Run the command again.",
  moveOffer:
    "Your notes stay where they are. If you want them in the folder “Better Cooking”, the command “Move my notes into Better Cooking” moves them, and it shows what moves before it moves anything.",
  moveTwoPlaces:
    "Your Better Cooking notes lie in two places: at the top of the vault and in the folder “Better Cooking”. The command “Move my notes into Better Cooking” shows what moves before it moves anything. The command does not merge two recipe folders: if recipes lie in both, it shows them as blocked, so put them together by hand first. Until then the plugin shows the recipes at the top and not those in the folder, and an open job whose note lies in the folder can stay open. The other way out is a fixed path in the settings.",
  moveUnfinishedHint: "A move of your notes is unfinished. Run the command again, then the prices are back.",
};
