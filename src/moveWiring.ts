// The wiring of the command "Move my notes into Better Cooking" (ADR 0015) to the plugin, kept out of src/main.ts. Tested through tests/moveNotesService.test.ts.
import type BetterCookingPlugin from "./main";
import { MoveNotes } from "./moveNotesService";

export function createMover(p: BetterCookingPlugin): MoveNotes {
  return new MoveNotes({
    app: p.app,
    noteLang: () => p.noteLang(),
    lists: p.lists,
    catalogs: p.priceCatalogs,
    settings: () => p.settings,
    save: (change) => p.save(change),
    recipeFolder: () => p.resolvedFolder(),
    receiptsInUse: () => p.receipts.oldPlaceInUse(),
  });
}
