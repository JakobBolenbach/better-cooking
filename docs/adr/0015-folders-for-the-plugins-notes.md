# 0015: Folders for the plugin's notes

- Status: Accepted (owner decision 06.12.2026)
- Date: 2026-12-06
- Decided by: Jakob Bolenbach (owner decision 06.12.2026, issue #416); the choices of the Engineer are listed in their own section and stand only until the owner confirms or changes them

## Context

Today the plugin's notes lie where history put them: the recipe folder `Recipes` (setting `folder`), the shopping list and the meal plan at the top of the vault, the Stores note and the loyalty cards note next to the shopping list, the fetched prices in `Preise/` or `Prices/` next to the Stores note, and card photos wherever Obsidian's attachment setting says (`docs/architecture.md`, "What the plugin writes" and "List note files"). A vault of a user who cooks with the plugin therefore has four or five loose notes at the top and no one place to point at when the user asks "which of this is yours?".

Two more kinds of data are coming: receipts (ADR 0014, proposed) and stores the plugin does not support, with flyers the user imports (issue #414). Receipts and loyalty card numbers are the most private things the plugin handles, and the user may want to keep them out of a sync, a shared vault or a published folder. That needs a folder to name.

The facts that shape the decision (checked against the source and the Obsidian help):

- A path setting that is empty means "automatic" (top of the vault, or next to the shopping list). An empty setting follows a changed default, an explicit path does not.
- `data.json` is not synchronised in every setup (Obsidian Sync needs the plugin list switched on by hand), so a second device may keep its own old paths.
- The prices folder lies next to the Stores note and is found there (`src/priceCatalogService.ts`); the fetch state (one try per chain and day) lives in those notes, so the Stores note and the prices folder must move together.
- Moving with `fileManager.renameFile` lets Obsidian update links, if the user has the setting on; a copy would leave links on the old file and give sync two copies.

## Decision (owner, 06.12.2026)

1. **One parent folder for new installations.** A new installation puts everything under `Better Cooking/`: the shopping list, the meal plan, the Stores note, the recipes and the prices folder.
2. **A folder `Privat/` inside it** for what is personal: the loyalty cards note and the receipts, the receipts in year folders (`Kassenbons/<year>/`, ADR 0014).
3. **Receipt originals** (the PDF or photo, only if the user chooses to keep it, ADR 0014) get an optional attachments folder in the same place. It is created only when the first original is kept.
4. **Own stores** (issue #414, its own ADR) are sections in the Stores note, not folders.
5. **Flyers the user imports are read, not stored.** The PDF is not copied into the vault; the prices read from it go to the plugin's own notes.
6. **The recipe folder keeps its name `Recipes` in all languages** (the owner followed the recommendation). Inside it nothing changes: `Bilder/`, `Vorversionen/` and `Verbesserungen/` stay as the import contract fixes them.
7. **Existing vaults stay as they are.** Nothing moves by itself. Moving happens only by an explicit command that first shows a preview of every move and then moves with Obsidian's `fileManager`, so links follow.
8. **Two rules, carried over from icm-architect** (MIT, https://github.com/RinDig/icm-architect; taken as inspiration only, no code or text copied):
   - **One folder, one job.** A folder holds one kind of thing. A new kind of data gets its own folder or its own note, not a corner of another.
   - **Keep what the user maintains apart from what the plugin overwrites.** Nobody should edit a note by hand that the next run replaces.

### The folders

```
Better Cooking/
  Shopping list.md      (Einkaufsliste.md)      user's, the plugin changes its checkbox lines
  Meal plan.md          (Wochenplan.md)         user's; Meal plan.ics is written next to it on export
  Stores.md             (Läden.md)              user's; the plugin writes only the parts listed in docs/architecture.md
  Recipes/              recipes, flat           user's and the processor's; Bilder/, Vorversionen/, Verbesserungen/ inside
  Prices/               (Preise/)               plugin-owned: one note per chain, overwritten by every fetch
  Private/              (Privat/)               personal data, see below
    Loyalty cards.md    (Kundenkarten.md)       user's, written by the card dialog
    Receipts/           (Kassenbons/)           one note per receipt, in year folders: Receipts/2026/...
    Attachments/        (Anhänge/)              only if the user keeps receipt originals
```

The names follow the note language like `Prices/` and `Preise/` do today: the plugin writes the name of the note language, and reads both. `Better Cooking` and `Recipes` are the same in every language. The German names are `Privat/`, `Kassenbons/<year>/`, `Anhänge/` and `Kundenkarten.md`, the English names are `Private/`, `Receipts/<year>/`, `Attachments/` and `Loyalty cards.md` (the default names of the cards note are the ones in `docs/architecture.md`).

### Who owns what

By the rule "keep what the user maintains apart from what the plugin overwrites", as `docs/architecture.md` already states it:

| Kind of note                                                    | Owner                                                                                      |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `Prices/<chain>.md` (marker in the front matter)                | **the plugin**: rewritten by every fetch, never edited by hand                             |
| Receipt notes (`better-cooking: receipt`, ADR 0014)             | **the plugin writes it once after the user's confirmation**; the user may correct it later |
| Recipe notes, shopping list, meal plan, Stores note, cards note | **the user**; the plugin changes only the fields and sections listed in the architecture   |
| `Recipes/Vorversionen/`, `Recipes/Verbesserungen/`              | the plugin (backups) and the processor (proposals); not for editing                        |

Ownership goes by the marker in the note, not by the folder, so a note the user moved is still recognised.

### `Privat/` is a name, not a protection

`Private/` (`Privat/`) is a **naming convention**. It gives the user one folder to exclude from a sync (Obsidian Sync can exclude folders per device), from a published site or from a folder share of another tool. **The plugin does not encrypt anything**, and the folder does not protect against a shared Sync vault (all collaborators of a shared vault get the whole vault) or against a folder that Obsidian Sync already synchronised (excluding it afterwards removes nothing from the remote vault). The README and the settings say so in one sentence. Receipts and card numbers also stay out of `data.json`, logs and tests as before (AGENTS.md).

### Existing vaults and the move command

- **No path changes by itself.** An existing installation keeps every path. The new defaults apply only to a new installation (`isNewInstall`, `src/installState.ts`) and to kinds of data that did not exist before (the receipts).
- **An explicit command**, "Move my notes into Better Cooking" (name to be fixed in the pull request), does the move. It
  1. first **pins the paths in use today** (shopping list, meal plan, Stores note, cards note) as explicit settings, so that nothing follows a changed default by accident;
  2. **shows a preview of every move**: old path, new path, kind of note, the number of links found, and every collision (a target that exists, a name that differs only in letter case); a collision is never overwritten and blocks that move;
  3. asks once, then moves with `app.fileManager.renameFile`, **one file at a time**, and sets each stored path (and the recipe folder setting `folder`, which does not follow a rename by itself) only after its move worked, so an interrupted run is valid and a second run continues;
  4. moves the **Stores note and `Prices/` together** (the prices folder is found next to the Stores note and carries the fetch state);
  5. writes nothing else and deletes nothing.
- **Links follow only if Obsidian is set to update links.** The preview names that setting and its current state.
- **The preview also warns** about what the plugin cannot see: a processor configuration that names the old recipe folder, queries (Dataview, Bases), bookmarks and other plugins that use the old paths, and other devices (they should be updated first, and `data.json` may not reach them).
- The loyalty cards note is moved by the command like the others; card photos are only moved if no other note embeds them (the check of the delete function).

## Choices by the Engineer (pending the owner's confirmation)

These go beyond the owner's decision and need Jakob's yes (or a change):

1. **New installations get explicit paths, not empty settings.** At the first start the plugin writes the paths of the new tree into the settings (`Better Cooking/Shopping list.md` and so on, in the note language of that moment). A later change of the language then never switches a file.
2. **Folder names follow the note language** (`Private/` and `Receipts/` for English, `Privat/` and `Kassenbons/` for German), both are read, as with `Prices/`. Alternative: German names for everyone.
3. **The cards note moves into `Private/` for new installations** and is no longer adopted next to the shopping list there. This amends ADR 0012 ("Cards note, default next to the shopping list") for new installations only.
4. **Card photos keep following Obsidian's attachment setting** (ADR 0012), as research showed that a fixed folder would override the user's choice. Receipt originals go to `Attachments/` (`Anhänge/`) in `Private/` only if the user keeps one.
5. **The move command also offers the recipe folder**, with the recipe folder setting set by the command, and it checks `coverUrls` and `listRecipes` (keys are paths) after the move. Whether Obsidian sends a rename event for every file inside a moved folder is not verified; the implementing pull request tests it in the end-to-end run and otherwise moves file by file.
6. **The move command is offered once in a notice** after an update, not forced, and can be run again at any time.

## Consequences

- **Code (the implementing pull request).** It changes these settings and defaults, and nothing else:
  - `folder`: default `Better Cooking/Recipes` for a new installation (stays `Recipes` for an existing one, which has it stored).
  - `shoppingList`, `mealPlan`, `storesNote`: for a new installation the first start writes `Better Cooking/<name>.md`; the Stores note and `Prices/` thereby lie in `Better Cooking/`.
  - `cardsNote`: for a new installation `Better Cooking/Private/<Loyalty cards | Kundenkarten>.md`.
  - new `receiptsFolder` (ADR 0014): default `Better Cooking/Private/<Receipts | Kassenbons>`, new installations and existing ones alike, as there is nothing to keep.
  - a new command with a preview dialog; `src/settings.ts`, `src/listFiles.ts`, `src/folder.ts`, the first-start guide and a pure module for the plan of moves, with tests (collisions, order, interrupted run).
- **Documents** (the same pull request): `docs/architecture.md` ("What the plugin writes", "List note files": a row for each new file), `docs/user-guide.md`, `docs/recipe-format.md` (the default recipe folder) and the comments of the settings. The README list "Network use, accounts and privacy" does not change (no new request); its privacy text gets the sentence about `Private/`.
- **ADR 0012** is amended in one place: where the cards note lies for a new installation (marked in its text). **ADR 0014** (proposed) takes the folder from this ADR.
- **A deeper tree on the phone** (one more folder level for the shopping list) is not verified to be a problem; the choice stays with the owner's decision.
- **Nothing is encrypted.** Users who need that use Obsidian's own tools or the file system.

## Alternatives

- **Everything at the top of the vault, as now:** nothing to move, but no folder to name for private data.
- **A recipe folder per language (`Rezepte`):** a new, language-dependent default with a risk of two folders after a language change; the owner followed the recommendation to keep `Recipes`.
- **A fixed attachments folder for card photos:** better against shared attachment folders, but it overrides the user's setting; kept as an option for later.
- **Prospect PDFs stored in the vault:** a flyer can be about 70 MB and has no use after reading.
- **Move without a preview, or copy and delete:** links and sync suffer; refused.
- **Own stores as prices notes with their own folders:** left to the ADR of issue #414.
