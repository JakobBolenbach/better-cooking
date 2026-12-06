# 0015: Folders for the plugin's notes

- Status: Accepted (owner decision 06.12.2026)
- Date: 2026-12-06
- Decided by: Jakob Bolenbach (owner decision 06.12.2026, issue #416); the choices of the Engineer are listed in their own section and stand only until the owner confirms or changes them

## Context

Today the plugin's notes lie where history put them: the recipe folder `Recipes` (setting `folder`), the shopping list and the meal plan at the top of the vault, the Stores note and the loyalty cards note next to the shopping list, the fetched prices in `Preise/` or `Prices/` next to the Stores note, and card photos wherever Obsidian's attachment setting says (`docs/architecture.md`, "What the plugin writes" and "List note files"). A vault of a user who cooks with the plugin therefore has four or five loose notes at the top and no one place to point at when the user asks "which of this is yours?".

Two more kinds of data are coming: receipts (ADR 0014, proposed) and stores the plugin does not support, with flyers the user imports (issue #414). Receipts and loyalty card numbers are the most private things the plugin handles, and the user may want to keep them out of a sync, a shared vault or a published folder. That needs a folder to name.

The facts that shape the decision (checked against the source and the Obsidian help):

- A path setting that is empty means "automatic" (top of the vault, or next to the shopping list). An empty setting follows a changed default, an explicit path does not. The recipe folder is the exception today: its default `Recipes` is a stored string (`DEFAULT_FOLDER`), so `data.json` cannot tell it from a path the user typed.
- `data.json` is not synchronised in every setup (Obsidian Sync needs the plugin list switched on by hand), so a second device may keep its own old paths. **A device without `data.json` is not a device without history:** a second device, a new phone or a reinstalled plugin has no `data.json` (`isNewInstall` in `src/installState.ts` is true there), while the vault it opens may already hold `Recipes/`, `Shopping list.md` and the rest at the old places. `isNewInstall` alone therefore says nothing about the vault.
- **A value the plugin writes into `data.json` travels.** Settings are merged three-way and, where both sides differ from the base, the file wins (`src/settingsMerge.ts`); every `save()` writes the whole settings object (also for the pruning of cover addresses, `follow` and `cleanRecords`). A default that one device derived from its vault and wrote as an explicit path would reach every other device, which may have a different vault state, and win there. Earlier drafts of this ADR guarded the receiving side with stamps and refusals; each guard left a new hole (devices with pinned paths, a state test that fires at every start, two different base rules). This ADR therefore removes the cause: **what depends on the vault is derived from the vault and never written down** ("Which layout a device uses").
- The prices folder lies next to the Stores note and is found there (`src/priceCatalogService.ts`); the fetch state (one try per chain and day) lives in those notes, so the Stores note and the prices folder must move together.
- Moving with `fileManager.renameFile` lets Obsidian update links, if the user has the setting on; a copy would leave links on the old file and give sync two copies.

## Decision (owner, 06.12.2026)

1. **One parent folder for new installations.** A new installation (in a vault without earlier notes of the plugin, see "Which layout a device uses") puts everything under `Better Cooking/`: the shopping list, the meal plan, the Stores note, the recipes and the prices folder.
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

The tree is the one of a new installation in an empty vault. In an existing vault only the receipts are new (the old layout, see "Which layout a device uses").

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

### Which layout a device uses

The layout is derived from the vault, not from synchronised settings. There are two layouts: the **old** one (the default places of today: `Recipes/`, the shopping list, plan, Stores note and cards note at the top of the vault, `Prices/` next to the Stores note, receipts in `Privat/Kassenbons` or `Private/Receipts` at the top) and the **new tree** (the table under "The folders").

1. **Explicit paths always win.** A path key that holds a path (typed by the user, pinned by the move command, or changed by the user's own rename, see below) is used as it is, in every layout. The layout only decides the keys left at their default (empty, "automatic"; for `folder` also a stored `Recipes`, which cannot be told from the default). It decides them **as one unit**, never key by key.
2. **The decision**, made from three facts about this vault (file list, folder names and markers; no file content beyond the markers):

   | Earlier notes of the plugin at the old default places | Folder `Better Cooking/` exists | Layout                                                                |
   | ----------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------- |
   | yes                                                   | no                              | old                                                                   |
   | yes                                                   | yes                             | **old** (both exist: the old notes win, the move command is offered)  |
   | no                                                    | yes                             | new tree                                                              |
   | no                                                    | no                              | new tree on a device that is a new install, old on every other device |

   "Earlier notes" are: a folder `Recipes` (also in the language names) with at least one recipe note; a note with a default name at the top of the vault (`Shopping list`, `Meal plan`, `Stores`, `Loyalty cards`, or the German names) **that has entries** (checkbox lines, plan entries, a store section, a card; the count `ListFiles` keeps today, as ADR 0012 already requires for cards); a `Prices/` (`Preise/`) folder with notes that carry the plugin's marker; a note with the receipt marker in `Privat/Kassenbons` or `Private/Receipts` at the top. A hand-made list with entries counts as well; that is the price of a rule without state.

3. **"A device that is a new install"** is `isNewInstall` read in `onload`, remembered in the device-local storage (not in `data.json`, as `installState` already does) until the layout has been decided by the vault once, that is, until a note or the folder `Better Cooking/` exists. Without that memory a new install that saved one setting would count as an existing device at its next start and create the old layout in a vault that never had it.
4. **When it runs.** The facts are available after layout ready; the result is cached and worked out again when a note or folder is created, renamed or deleted (`ListFiles.forget`, which does this for resolved paths today). Until layout ready nothing creates a note, and reads resolve the old way. The decision is a pure function of the facts (`src/layout.ts`, tests in `tests/`), the facts are collected by a small vault adapter next to `src/listFiles.ts`; `src/settingsMerge.ts` and `src/settingsSync.ts` do not change.
5. **Defaults are never written as explicit paths.** The first start writes no path, `noteFormat` is the only thing a new install stores (it is not a path and fixes the note language, so a later language change does not switch a file). What the implementing pull request changes where today's code pins a default:
   - `folder`: the default becomes empty (automatic); a stored `Recipes` is read as automatic. Nothing is migrated in `data.json`.
   - the cards note: `src/main.ts` (`pin`) and ADR 0012 pin the note "with every write while no path is set". The pin stays only for a note that does **not** lie at the place the layout gives (a note the plugin found elsewhere, which is the user's choice from then on); a note at the layout's own place is not pinned.
   - `ListFiles.pinBeside` acts when the user changes the shopping list's path (an explicit change by the user) and keeps pinning the Stores and cards notes that lie beside the old place, so they do not seem to vanish; `follow` pins a note the user renamed. Both write a path because the user moved a note, not because a layout was derived; they stay.
   - `receiptsFolder` is **not** pinned at the first receipt any more (replaces Engineer choice 9 of the first draft). Its automatic place depends on the layout only, not on the shopping list's path: `Better Cooking/Privat/Kassenbons` (`Better Cooking/Private/Receipts`) in the new tree, `Privat/Kassenbons` (`Private/Receipts`) at the top in the old layout. A moved shopping list therefore does not take the receipts with it, and receipts at the old place are themselves evidence for the old layout.
6. **Both places, read.** When both layouts have notes (the "both exist" row), history and the duplicate check of receipts read both automatic places, and a notice says once per session that the notes lie in two places and offers the move command. Nothing is moved by itself.
7. **Known limit, stated plainly.** A fresh device whose vault has not finished syncing may create a note in `Better Cooking/` before the old notes arrive (the vault looks empty). Afterwards the old notes win by row 2 and the library shows the old place; the stray note lies in the new tree and the move command's preview lists it (nothing is overwritten). The same row flips a tree vault to the old layout when a note that counts as "earlier" appears at an old place (for example a processor that writes into `Recipes/`); the notice and the move command are the way out. An explicit path from a synchronised `data.json` (a move by the command on another device) can arrive before the moved notes; until they arrive the plugin shows an empty list and may create the note at the explicit path. No other state is involved, no write of `data.json` waits for anything, and a restart, a new device or a reinstall derive the same layout from the same vault.

### Existing vaults and the move command

- **Nothing is written at the first start.** See "Which layout a device uses": the new tree is derived, never stored, so no write of `data.json` waits for a vault check and no base has to move with a tree.
- **No other path changes by itself.** An existing installation keeps every path. The new defaults apply to a new installation as defined above and to kinds of data that did not exist before (the receipts).
- **An explicit command** (owner decision 7; the details of the steps are Engineer choices 8, 9 and 11), "Move my notes into Better Cooking" (name to be fixed in the pull request), does the move. It
  1. first **pins the paths in use today** (shopping list, meal plan, Stores note, cards note and the receipts folder, ADR 0014) as explicit settings, so that nothing follows a layout that changes while the move runs. These paths are written by a command of the user, which is the one place where today's places become explicit;
  2. **shows a preview of every move**: old path, new path, kind of note, the number of links found, and every collision (a target that exists, a name that differs only in letter case); a collision is never overwritten and blocks that move;
  3. asks once, then moves with `app.fileManager.renameFile`, **one file at a time**. The handlers that already exist for a renamed list note (`follow` and `pinBeside`, `src/main.ts`, `src/listFiles.ts`) set a pinned path when its note is renamed; the command does not fight them: it moves, then **checks** that the stored path is the new one and sets it if it is not. Because step 1 pinned every path, `pinBeside` (which acts only on an empty setting) has nothing to do. The recipe folder setting `folder`, which does not follow a rename, is set by the command after its move;
  4. treats the **Stores note and `Prices/` as one pair with its own rule**. The prices folder is found next to the Stores note and carries the fetch state (one try per chain and day), so an interrupted run between the two moves would let the next fetch create a second `Prices/` and lose that state. In either order. Therefore the command **stores an "unfinished move" mark in the settings before it moves the first of the pair**, and removes it after both moves and their paths are in place. While the mark is set, **price fetches are refused** with the message "A move of your notes is unfinished. Run the command again." and the command, run again, finishes the pair. **The plan** looks for `Prices/` next to the Stores note (`src/priceCatalogService.ts`), so during an unfinished move prices that were fetched earlier can be missing from it; the plan therefore shows the same sentence as a hint at its top, and the prices are back after the second run. **Other devices:** the mark lies in `data.json`, so where the file is synchronised, those devices refuse fetches and show the hint too. That is wanted: the pair is split for all of them until the move is finished. The mark is the only state the command keeps. For every other kind of note the rule "an interrupted run is valid and a second run continues" holds as written;
  5. **moves the receipts with it.** The receipts folder is a kind of its own in the preview: the notes that carry the receipt marker (and the originals they link in `original`) are moved file by file into `Better Cooking/Privat/Kassenbons/` (`Private/Receipts/`), keeping their year folders. **Only marked notes move**, never a note that merely lies in the same folder (`Privat/` is a name users may have used for something else, see Engineer choice 7). The setting `receiptsFolder` is set by the command after its move, and the folder for originals follows it (it lies beside it). An interrupted run is valid, as for the other notes, because **until the move is finished history and the duplicate check read two folders: the old pinned folder and the target folder below `Better Cooking/`** (ADR 0014 takes this wording over; until its pull request #391 has it, this ADR is the reference), each recursively;
  6. writes nothing else and deletes nothing.
- **Links follow only if Obsidian is set to update links.** The preview names that setting and its current state.
- **The preview also warns** about what the plugin cannot see: a processor configuration that names the old recipe folder, queries (Dataview, Bases), bookmarks and other plugins that use the old paths, and other devices (they should be updated first, and `data.json` may not reach them).
- The loyalty cards note is moved by the command like the others; card photos are only moved if no other note embeds them (the check of the delete function).
- **Receipts in an existing vault** lie at the top of the vault in `Privat/Kassenbons` (`Private/Receipts`), not in a new parent folder, as long as the layout is the old one (the setting `receiptsFolder` is empty, meaning "automatic", see Consequences). The place is **not pinned**: it depends on the layout, not on the shopping list, so a moved shopping list does not leave receipts behind, and receipts at that place count as earlier notes ("Which layout a device uses"). Until the command has run the user has two places to exclude from a sync, not one: `Privat/` for the receipts and the cards note. The user guide and the settings say so. After the command all of it lies in `Better Cooking/Privat/`.

## Choices by the Engineer (pending the owner's confirmation)

These go beyond the owner's decision and need Jakob's yes (or a change):

1. **The layout is derived from the vault and never written to `data.json`** ("Which layout a device uses"). It replaces the first draft's in-memory tree with a moving base, the write wait, the move stamp and the receiver-side refusal, which are removed completely. The note language comes from `noteFormat`, which a new installation fixes at the first start, so a later change of the language never switches a file.
2. **Folder names follow the note language** (`Private/` and `Receipts/` for English, `Privat/` and `Kassenbons/` for German), both are read, as with `Prices/`. Alternative: German names for everyone.
3. **The cards note of a new installation is no longer adopted next to the shopping list.** The owner decided the place (`Privat/`, decision 2); what remains for the owner is only this consequence: a note with a card that lies next to the shopping list is not taken over in a new installation, because a vault with such a note has earlier notes, so the old layout applies (see "Which layout a device uses"). This amends ADR 0012 for new installations only.
4. **Card photos keep following Obsidian's attachment setting** (ADR 0012), as research showed that a fixed folder would override the user's choice. Receipt originals go to `Attachments/` (`Anhänge/`) in `Private/` only if the user keeps one.
5. **The move command also offers the recipe folder**, with the recipe folder setting set by the command, and it checks `coverUrls` and `listRecipes` (keys are paths) after the move. Whether Obsidian sends a rename event for every file inside a moved folder is not verified; the implementing pull request tests it in the end-to-end run and otherwise moves file by file.
6. **The move command is offered once in a notice** after an update, not forced, and can be run again at any time.
7. **Receipts in an existing vault** go to `Privat/<Kassenbons | Receipts>` next to the shopping list (setting `receiptsFolder` empty = automatic), not to `Better Cooking/` (the owner decided "for new installations" only). Alternative: `Better Cooking/Privat/...` for everyone, which creates a parent folder with one subfolder in a vault that has none. **Argument against the top-level place:** `Privat/` is a common folder name in German vaults, so the plugin may find a folder of that name that is not its own and would put receipts into it, which mixes plugin data and user data against "one folder, one job". The plugin cannot promise that such a folder is free; what is promised is that the move command moves **only marked notes**, never a note it did not write, and the preview says so. Mitigation to decide with the answer: a free name (`Privat (Better Cooking)`) when `Privat/` exists and holds notes without the receipt marker. **Owner question.** ADR 0014 says the same.
8. **The unfinished-move mark and the refusal of price fetches** while it is set (step 4 of the command) are mine. The mark is the only new synchronised setting; there is no move stamp.
9. **The receipts folder is not pinned at the first receipt; the command pins it and moves it** (step 1 and step 5 of the command). Its automatic place follows the layout only. Alternative: pin at the first receipt; refused, because it writes a derived default into `data.json` (the cause of the receiver-side problems of the first draft).
10. **The layout rule and its table** ("Which layout a device uses"), including that a note with entries counts as earlier, that a new install is remembered device-locally until the vault has decided, and the notice when both places have notes. The known limit of a vault still syncing is accepted, not solved. Alternative: keep the decision open until the first plugin note is made; unnecessary now, because the layout is worked out again at every look and nothing is stored.
11. **The names of the modules:** `src/layout.ts` (pure: the decision of the table), `src/moveNotesPlan.ts` (pure: plan, collisions, order), `src/moveNotesService.ts` and `src/moveNotesView.ts`, after the pattern of `migratePlan.ts`, `migrateService.ts` and `migrateView.ts` (the move to prices per chain, issue #327). The name `move*` is used because `migrate*` is taken; the preview dialog may reuse the sections of `migrateView.ts` where they fit, to avoid a second copy.
12. **No receiver-side protection and no state in `data.json` for the layout.** Because defaults are never written, a synchronised `data.json` carries only explicit paths, and those describe real files (the user's, or the move command's). Alternatives refused: stamps and refusals in the merge (they kept growing holes, see Context), a device-local override with a special base.

## Consequences

- **Code (the implementing pull request).** It changes these settings and defaults, and nothing else:
  - `folder`: the default becomes empty (automatic); a stored `Recipes` reads as automatic. Automatic means `Better Cooking/Recipes` in the new tree and `Recipes` in the old layout.
  - `shoppingList`, `mealPlan`, `storesNote`: automatic means `Better Cooking/Shopping list.md` | `Better Cooking/Einkaufsliste.md`, `Better Cooking/Meal plan.md` | `Better Cooking/Wochenplan.md`, `Better Cooking/Stores.md` | `Better Cooking/Läden.md` in the new tree (the Stores note and `Prices/` | `Preise/` thereby lie in `Better Cooking/`), the top of the vault in the old layout. Nothing is stored.
  - `cardsNote`: automatic means `Better Cooking/Private/Loyalty cards.md` (English) | `Better Cooking/Privat/Kundenkarten.md` (German) in the new tree, next to the shopping list in the old layout; the pin of ADR 0012 stays only for a note away from that place.
  - new `receiptsFolder` (ADR 0014): empty means automatic, and the automatic place is `Better Cooking/Privat/Kassenbons` | `Better Cooking/Private/Receipts` in the new tree and `Privat/Kassenbons` | `Private/Receipts` at the top in the old layout (Engineer choice 7, owner question). It is not pinned. The receipts lie in year folders below it.
  - one new synchronised setting, the unfinished-move mark (Engineer choice 8). `src/settingsMerge.ts` and `src/settingsSync.ts` do not change; `src/main.ts` changes the cards pin, `src/listFiles.ts` gets the layout facts and the resolution of the automatic paths.
  - the move command also moves marked receipts and sets `receiptsFolder`;
  - a new command with a preview dialog; `src/settings.ts`, `src/listFiles.ts`, `src/folder.ts`, `src/installState.ts` (the device-local memory of a new install), `src/layout.ts`, the notice for two places, the first-start guide and the modules of Engineer choice 11, with tests (below).
- **Test points for the implementing pull request**, each failing before the change:
  - second device: no `data.json`, a vault with `Recipes/` holding a recipe and a top-level `Einkaufsliste.md` with entries: old layout, nothing is written, no `Better Cooking/` folder is made;
  - an empty vault on a new install: new tree, and `data.json` holds no path after any write (cover pruning, `follow`, a changed setting); the same vault after a restart where a setting had been saved: still the new tree (the device-local memory);
  - an empty vault on a device that is not a new install: old layout;
  - the table, one test per row: earlier notes only, both, folder only, neither (new install and not);
  - explicit paths win in every row, and the keys at default are decided together: a pinned cards note with the other keys at default does not split the layout;
  - a device with a renamed list note (`follow`) or an own recipe folder keeps those paths, and the keys at default still follow the vault;
  - a `data.json` that arrives with an empty value or `Recipes` for `folder` does not change the layout; a stored `Recipes` reads as automatic;
  - the vault state changes at run time (a note created, the old notes arrive): the layout is worked out again, both exist means old plus the notice, and nothing is moved or written;
  - before layout ready nothing creates a note; an external settings change before it has nothing to protect;
  - the cards pin: a note at the layout's own place is not pinned, a note found elsewhere is; `pinBeside` and `follow` still pin after the user's change;
  - receipts: the automatic place follows the layout, not the shopping list; a moved shopping list leaves the receipts findable; receipts at the old place count as earlier notes; with both places, history and the duplicate check read both;
  - an interruption in the middle of the receipt move: history and the duplicate check find the receipts in the old and in the new folder;
  - a vault with notes that arrive after a note was made in `Better Cooking/`: the old notes win, the preview lists the stray note and the collisions and moves nothing over an existing file (the known limit);
  - the move command moves marked receipts and leaves unmarked notes in the same folder;
  - while the move mark is set, the plan shows the hint and fetches are refused, also on a second device that has read the mark;
  - the language is changed after the first start: existing folders and notes of either language name are found first, no file is switched;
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
- **Stamps, refusals and a moving base in the synchronised settings (first draft):** protects the receiver, but needs state in `data.json` and grew a hole with every review round (pinned paths, a test at every start, two base rules); refused for the rule "derived from the vault".
- **Explicit paths written at the first start:** protects against a later language change, which `noteFormat` already does; it writes a vault-dependent default into a file that other devices read; refused.
- **Move without a preview, or copy and delete:** links and sync suffer; refused.
- **Own stores as prices notes with their own folders, and where the prices of a flyer from an own store go:** left to the ADR of issue #414.
