# 0015: Folders for the plugin's notes

- Status: Accepted (owner decision 06.12.2026)
- Date: 2026-12-06
- Decided by: Jakob Bolenbach (owner decision 06.12.2026, issue #416); the choices of the Engineer are listed in their own section and stand only until the owner confirms or changes them

## Context

Today the plugin's notes lie where history put them: the recipe folder `Recipes` (setting `folder`), the shopping list and the meal plan at the top of the vault, the Stores note and the loyalty cards note next to the shopping list, the fetched prices in `Preise/` or `Prices/` next to the Stores note, and card photos wherever Obsidian's attachment setting says (`docs/architecture.md`, "What the plugin writes" and "List note files"). A vault of a user who cooks with the plugin therefore has four or five loose notes at the top and no one place to point at when the user asks "which of this is yours?".

Two more kinds of data are coming: receipts (ADR 0014, proposed) and stores the plugin does not support, with flyers the user imports (issue #414). Receipts and loyalty card numbers are the most private things the plugin handles, and the user may want to keep them out of a sync, a shared vault or a published folder. That needs a folder to name.

The facts that shape the decision (checked against the source and the Obsidian help):

- A path setting that is empty means "automatic" (top of the vault, or next to the shopping list). An empty setting follows a changed default, an explicit path does not.
- `data.json` is not synchronised in every setup (Obsidian Sync needs the plugin list switched on by hand), so a second device may keep its own old paths. **A device without `data.json` is not a device without history:** a second device, a new phone or a reinstalled plugin has no `data.json` (`isNewInstall` in `src/installState.ts` is true there), while the vault it opens may already hold `Recipes/`, `Shopping list.md` and the rest at the old places. `isNewInstall` alone therefore says nothing about the vault.
- The settings of two devices are merged three-way, and where both sides differ from the base, the file wins (`src/settingsMerge.ts`). A device that wrote new paths at its first start would therefore push them to a device that arrives later with its old `data.json`, or take the file's old ones, depending on who is first. Writing nothing at the first start avoids the race.
- The prices folder lies next to the Stores note and is found there (`src/priceCatalogService.ts`); the fetch state (one try per chain and day) lives in those notes, so the Stores note and the prices folder must move together.
- Moving with `fileManager.renameFile` lets Obsidian update links, if the user has the setting on; a copy would leave links on the old file and give sync two copies.

## Decision (owner, 06.12.2026)

1. **One parent folder for new installations.** A new installation (in a vault without earlier notes of the plugin, see "Existing vaults") puts everything under `Better Cooking/`: the shopping list, the meal plan, the Stores note, the recipes and the prices folder.
2. **A folder `Privat/` inside it** for what is personal: the loyalty cards note and the receipts, the receipts in year folders (`Kassenbons/<year>/`, ADR 0014).
3. **Receipt originals** (the PDF or photo, only if the user chooses to keep it, ADR 0014) get an optional attachments folder in the same place. It is created only when the first original is kept.
4. **Own stores** (issue #414, its own ADR) are sections in the Stores note, not folders.
5. **Flyers the user imports are read, not stored.** The PDF is not copied into the vault. Where the prices read from it go is not decided here (issue #414).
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

The tree is the one of a new installation in an empty vault. In an existing vault only the receipts are new (see "Existing vaults").

The names follow the note language like `Prices/` and `Preise/` do today: the plugin writes the name of the note language, and reads both. `Better Cooking` and `Recipes` are the same in every language. The German names are `Privat/`, `Kassenbons/<year>/`, `Anhänge/` and `Kundenkarten.md`, the English names are `Private/`, `Receipts/<year>/`, `Attachments/` and `Loyalty cards.md` (the default names of the cards note are the ones in `docs/architecture.md`).

### Who owns what

By the rule "keep what the user maintains apart from what the plugin overwrites", as `docs/architecture.md` already states it:

| Kind of note                                                    | Owner                                                                                                                                              |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Prices/<chain>.md` (marker in the front matter)                | **the plugin**: rewritten by every fetch, never edited by hand                                                                                     |
| Receipt notes (`better-cooking: receipt`, ADR 0014)             | **the plugin writes it after the user's confirmation** (a new review of the same receipt writes it again, ADR 0014); the user may correct it later |
| Recipe notes, shopping list, meal plan, Stores note, cards note | **the user**; the plugin changes only the fields and sections listed in the architecture                                                           |
| `Recipes/Vorversionen/`, `Recipes/Verbesserungen/`              | the plugin (backups) and the processor (proposals); not for editing                                                                                |

Ownership goes by the marker in the note, not by the folder, so a note the user moved is still recognised.

### `Privat/` is a name, not a protection

`Private/` (`Privat/`) is a **naming convention**. It gives the user one folder to exclude from a sync (Obsidian Sync can exclude folders per device), from a published site or from a folder share of another tool. **The plugin does not encrypt anything**, and the folder does not protect against a shared Sync vault (all collaborators of a shared vault get the whole vault) or against a folder that Obsidian Sync already synchronised (excluding it afterwards removes nothing from the remote vault). The README and the settings say so in one sentence. Receipts and card numbers also stay out of `data.json`, logs and tests as before (AGENTS.md).

### Existing vaults and the move command

- **When the new defaults apply.** Only when **both** hold: `isNewInstall` (no `data.json`, no device-local value of an earlier version) **and** the vault holds no earlier notes of the plugin. "Earlier notes" means: a folder with the old default name `Recipes` that holds at least one recipe note, a note with a default name at the top of the vault (`Shopping list`, `Meal plan`, `Stores`, `Loyalty cards`, or their German names, the cards note only if it has a card, as ADR 0012 already requires), or a `Prices/` (`Preise/`) folder with notes that carry the plugin's marker. If one is found, the installation keeps the old defaults (empty settings, automatic), exactly like an existing one. The check reads file names and, for the folders and notes named above, their markers; it runs once the vault's file list is available (after layout ready), and until then the settings resolve the old way.
- **The second device is the case this rule is for.** A new phone, a reinstalled plugin or a device without plugin sync opens a vault that already has the notes at the old places: it keeps the old defaults and shows the same library, the same shopping list and the same plan. It does not create a second `Better Cooking/` tree beside them. A vault that is really empty gets the new tree. A vault whose notes have not arrived yet (sync still running) cannot be told from an empty one; the next point makes that case harmless.
- **Nothing is written at the first start.** The defaults of the new tree are held in memory only, as `noteFormat` is today (`src/main.ts`), and are stored with the first real save by the user, like every other setting. If a `data.json` from another device arrives before that, the merge takes it (the file wins where this device changed nothing, `src/settingsMerge.ts`), and the in-memory defaults are gone. No device switches the other's paths.
- **No other path changes by itself.** An existing installation keeps every path. The new defaults apply to a new installation as defined above and to kinds of data that did not exist before (the receipts).
- **An explicit command**, "Move my notes into Better Cooking" (name to be fixed in the pull request), does the move. It
  1. first **pins the paths in use today** (shopping list, meal plan, Stores note, cards note) as explicit settings, so that nothing follows a changed default by accident;
  2. **shows a preview of every move**: old path, new path, kind of note, the number of links found, and every collision (a target that exists, a name that differs only in letter case); a collision is never overwritten and blocks that move;
  3. asks once, then moves with `app.fileManager.renameFile`, **one file at a time**. The handlers that already exist for a renamed list note (`follow` and `pinBeside`, `src/main.ts`, `src/listFiles.ts`) set a pinned path when its note is renamed; the command does not fight them: it moves, then **checks** that the stored path is the new one and sets it if it is not. Because step 1 pinned every path, `pinBeside` (which acts only on an empty setting) has nothing to do. The recipe folder setting `folder`, which does not follow a rename, is set by the command after its move;
  4. treats the **Stores note and `Prices/` as one pair with its own rule**. The prices folder is found next to the Stores note and carries the fetch state (one try per chain and day), so an interrupted run between the two moves would let the next fetch create a second `Prices/` and lose that state. In either order. Therefore the command **stores an "unfinished move" mark in the settings before it moves the first of the pair**, and removes it after both moves and their paths are in place. While the mark is set, **price fetches are refused** with the message "A move of your notes is unfinished. Run the command again." and the command, run again, finishes the pair. The mark is the only state the command keeps. For every other kind of note the rule "an interrupted run is valid and a second run continues" holds as written;
  5. writes nothing else and deletes nothing.
- **Links follow only if Obsidian is set to update links.** The preview names that setting and its current state.
- **The preview also warns** about what the plugin cannot see: a processor configuration that names the old recipe folder, queries (Dataview, Bases), bookmarks and other plugins that use the old paths, and other devices (they should be updated first, and `data.json` may not reach them).
- The loyalty cards note is moved by the command like the others; card photos are only moved if no other note embeds them (the check of the delete function).
- **Receipts in an existing vault** lie beside the shopping list, not in a new parent folder (the setting `receiptsFolder` is empty, meaning "automatic", see Consequences), and the cards note stays where it is until the command moves it. Until then the user has two places to exclude from a sync, not one: `Privat/` for the receipts and the cards note. The user guide and the settings say so. After the command all of it lies in `Better Cooking/Privat/`.

## Choices by the Engineer (pending the owner's confirmation)

These go beyond the owner's decision and need Jakob's yes (or a change):

1. **The new tree is held in memory at the first start and stored with the first real save** (not written at the first start, see "Existing vaults"). The paths are explicit strings in the note language of `noteFormat`, which a new installation fixes at the same moment, so a later change of the language never switches a file.
2. **Folder names follow the note language** (`Private/` and `Receipts/` for English, `Privat/` and `Kassenbons/` for German), both are read, as with `Prices/`. Alternative: German names for everyone.
3. **The cards note of a new installation is no longer adopted next to the shopping list.** The owner decided the place (`Privat/`, decision 2); what remains for the owner is only this consequence: a note with a card that lies next to the shopping list is not taken over in a new installation, because a vault with such a note is not a new installation (see "Existing vaults"). This amends ADR 0012 for new installations only.
4. **Card photos keep following Obsidian's attachment setting** (ADR 0012), as research showed that a fixed folder would override the user's choice. Receipt originals go to `Attachments/` (`Anhänge/`) in `Private/` only if the user keeps one.
5. **The move command also offers the recipe folder**, with the recipe folder setting set by the command, and it checks `coverUrls` and `listRecipes` (keys are paths) after the move. Whether Obsidian sends a rename event for every file inside a moved folder is not verified; the implementing pull request tests it in the end-to-end run and otherwise moves file by file.
6. **The move command is offered once in a notice** after an update, not forced, and can be run again at any time.
7. **Receipts in an existing vault** go to `Privat/<Kassenbons | Receipts>` next to the shopping list (setting `receiptsFolder` empty = automatic), not to `Better Cooking/` (the owner decided "for new installations" only). Alternative: `Better Cooking/Privat/...` for everyone, which creates a parent folder with one subfolder in a vault that has none. **Owner question.** ADR 0014 says the same.
8. **The unfinished-move mark and the refusal of price fetches** while it is set (step 4 of the command) are mine.
9. **The names of the modules:** `src/moveNotesPlan.ts` (pure: plan, collisions, order), `src/moveNotesService.ts` and `src/moveNotesView.ts`, after the pattern of `migratePlan.ts`, `migrateService.ts` and `migrateView.ts` (the move to prices per chain, issue #327). The name `move*` is used because `migrate*` is taken; the preview dialog may reuse the sections of `migrateView.ts` where they fit, to avoid a second copy.

## Consequences

- **Code (the implementing pull request).** It changes these settings and defaults, and nothing else:
  - `folder`: default `Better Cooking/Recipes` for a new installation (stays `Recipes` for an existing one, which has it stored, and for a vault that already has notes).
  - `shoppingList`, `mealPlan`, `storesNote`: for a new installation (as defined in "Existing vaults") the defaults are `Better Cooking/Shopping list.md` | `Better Cooking/Einkaufsliste.md`, `Better Cooking/Meal plan.md` | `Better Cooking/Wochenplan.md`, `Better Cooking/Stores.md` | `Better Cooking/Läden.md`, held in memory at the first start and stored with the first real save; the Stores note and `Prices/` | `Preise/` thereby lie in `Better Cooking/`.
  - `cardsNote`: for a new installation `Better Cooking/Private/Loyalty cards.md` (English) | `Better Cooking/Privat/Kundenkarten.md` (German).
  - new `receiptsFolder` (ADR 0014): empty means automatic, and the automatic place is `Privat/Kassenbons` (German) | `Private/Receipts` (English) next to the shopping list: `Better Cooking/Privat/Kassenbons` | `Better Cooking/Private/Receipts` in a new installation, `Privat/Kassenbons` | `Private/Receipts` at the top of the vault in an existing one (Engineer choice 7, owner question). The receipts lie in year folders below it.
  - new setting for the unfinished-move mark (Engineer choice 8).
  - a new command with a preview dialog; `src/settings.ts`, `src/listFiles.ts`, `src/folder.ts`, `src/installState.ts` or a neighbour for the vault check, the first-start guide and the modules of Engineer choice 9, with tests (below).
- **Test points for the implementing pull request**, each failing before the change:
  - second device: no `data.json`, a vault with `Recipes/` holding a recipe and a top-level `Einkaufsliste.md`: the old defaults stay, nothing is written, no `Better Cooking/` folder is made;
  - an empty vault gets the new tree, and nothing is written before the first real save;
  - a `data.json` that arrives after the first start wins in the merge, and this device writes none of the in-memory defaults over it;
  - the language is changed after the first save: no path changes;
  - the move command: collisions (target exists, case-only difference), an interrupted run for ordinary notes continues, an interrupted run between the Stores note and `Prices/` refuses fetches and is finished by a second run, and no second `Prices/` is made in any order; the stored path is the new one after each move, with `follow` active.
- **Documents** (the same pull request): `docs/architecture.md` ("What the plugin writes", "List note files": a row for each new file), `docs/user-guide.md`, `docs/recipe-format.md` (the default recipe folder) and the comments of the settings. The README list "Network use, accounts and privacy" does not change (no new request); its privacy text gets the sentence about `Private/`.
- **ADR 0012** is supplemented in one place: where the cards note lies for a new installation (marked in its text; the note's default next to the shopping list stays valid for every other vault). **ADR 0014** (proposed) takes the folder from this ADR; this ADR must be merged first, as ADR 0014 refers to it.
- **A deeper tree on the phone** (one more folder level for the shopping list) is not verified to be a problem; the choice stays with the owner's decision.
- **Nothing is encrypted.** Users who need that use Obsidian's own tools or the file system.

## Alternatives

- **Everything at the top of the vault, as now:** nothing to move, but no folder to name for private data.
- **A recipe folder per language (`Rezepte`):** a new, language-dependent default with a risk of two folders after a language change; the owner followed the recommendation to keep `Recipes`.
- **A fixed attachments folder for card photos:** better against shared attachment folders, but it overrides the user's setting; kept as an option for later.
- **Prospect PDFs stored in the vault:** a flyer can be about 70 MB and has no use after reading.
- **New defaults whenever `data.json` is missing:** simple, but wrong for a second device (see Context); refused.
- **Explicit paths written at the first start:** protects against a later language change, which `noteFormat` already does; it would start the race with a second device; refused.
- **Move without a preview, or copy and delete:** links and sync suffer; refused.
- **Own stores as prices notes with their own folders, and where the prices of a flyer from an own store go:** left to the ADR of issue #414.
