# 0019: Own stores and imported flyers

- Status: Proposed
- Date: 2026-12-06
- Decided by: not yet. Owner decision of 05.12.2026 (issue #414, ADR 0016 A7): users can add stores the plugin does not offer and import their own flyers for them, a PDF with a text layer first (read offline with pdf.js), image flyers later through the user's own AI. Everything below that goes beyond this sentence is an **Engineer choice pending the owner**; the owner questions are at the end, each with a recommendation. This ADR changes no code.

## Context

The plugin knows nine chains (`ChainId` in `src/chains/types.ts`). A user who shops at a store outside this list (a regional chain, a discounter the plugin does not read, a farm shop with a printed flyer) can today write a `## <Store>` section and hand-type price rows into the price book of the Stores note. Such a store is already a plan candidate "through the price book" (`src/chainPlanInput.ts`). What is missing is a way to get the **offers of a flyer** in without typing them.

What exists and can be reused (checked in the source):

- `readPdfText` (`src/pdfText.ts`): text items of every page through Obsidian's own pdf.js, bytes in memory only, nothing written, at most 300 pages and 120,000 items. It does no request.
- Lidl's flyer reader (`src/chains/lidlLayout.ts`, `lidlRows.ts`) turns text items into offer rows. **Little of it is generic, and the part that makes it safe is not.** Generic: the price test (`priceOf`), `plausiblePrice`, `cleanText`, `unitPriceText`, and the fitting of dates without a year (`validityDays`). **Tuned to Lidl's printing:** the validity pattern `VALID` (`lidlLayout.ts`) needs "Ab Mo. 28.12. bis Sa. 2.1."; the pack pattern (`PACK` in `lidlRows.ts` and `lidlLayout.ts`) needs the prefix "Je "; the unit-price pattern `UNIT` knows only "1 kg = x,xx" and "100 g = x,xx"; and the tile pairing (a price token of a large font, the name beside or above it) is Lidl's layout. On a foreign flyer these patterns mostly do not match: the validity falls back to typed dates, packs are not seen, and so **Lidl's safety net does not work**: a row is kept only if price divided by pack equals the printed unit price within 2 % plus a cent (`lidlRows.ts`, head comment), which catches a price paired with the wrong name. A foreign flyer therefore needs those patterns **widened** (below, point 3.3), without any change to what the Lidl tests expect.
- The prices note of a chain (`src/priceCatalog.ts`, `priceCatalogWrite.ts`, ADR 0012 "Storage"): front matter with a week and a preview week, an offers table (Product, Brand, Price, App price, Amount, Unit price, Deposit, From, Until, Id), invariants checked on every read, at most 1500 rows, texts defused. The plan, the matching (ADR 0012 "Matching") and the staleness rules already read it.
- ADR 0015 decided that own stores are **sections in the Stores note, not folders**, and that a **flyer PDF is read, not stored**. It left open where the prices read from it go. This ADR closes that.

## Decision (proposed)

All points are Engineer choices pending the owner unless the owner's sentence above says it.

### 1. An own store is a section in the Stores note

The user adds it in the Stores view with "Add own store" (name, optional place or distance as for any store). The plugin writes the heading `## <Name>` and the line `- Own store: yes` (`- Eigener Laden: ja`). That is the only line the plugin adds; there is **no `- Prices:` link line**. The line `- Prices:` is a line of the beta that migration D15 removes from chain sections (`migrateStores.ts`, `OWNED`); this ADR does not bring it back. Without `- Own store:` the section is a hand store as before; nothing existing changes meaning.

- **Name rule.** The name must not fold (`foldName`) to the name of a chain the plugin knows or to a name in use. The rule is also applied **when a chain is added later** (ADR 0016 A7 names Netto; users will add exactly the stores that become chains): an own store whose name now folds to a chain's name **keeps its section and its note untouched, is shown with the warning "Dieser Name gehört jetzt einer Kette, bitte umbenennen", and is not a plan candidate until it is renamed** (otherwise the candidate ids, `storeId(name)`, would collide with the chain's candidate in the planner). Nothing is lost and nothing is merged. A user who wants Lidl uses "Find stores".
- **No search, no fetch, no automatic anything** for an own store: it is not in the radius search, not in "Fetch prices", not in the automatic once-a-day try. Its place is typed by hand (the `- Distance:` line, or a row in the stops table the user writes), as for a hand store today.
- Own stores count against the setting "maximum number of stores" like any candidate.

### 2. The rows live in a prices note of the store, marked with their origin

**Where.** `Prices/Own stores/<Name>.md` (`Preise/Eigene Läden/<Name>.md`): a subfolder of the prices folder, **its own name space**. The prices folder is read by `PriceCatalogs.notes()` (the migration) only for notes directly in it, so a note in the subfolder is invisible to the migration by construction (a test must pin this). A chain note (`Prices/Netto.md`) and an own note of the same name are two files in two folders and can never overwrite each other. **Found by name only**, like a chain's note (`priceCatalogService.ts`: "by its name only: no link"): there is one way to find it. If the user renames the note in the file explorer, the store has no flyer rows until the next import and the view says so; the old note is left alone (the plugin never deletes one). A rename in the Stores view renames the note with `fileManager.renameFile`.

**Which format: the same table, a different header, and the code changes that follows from it.** The offers table (Product, Brand, Price, App price, Amount, Unit price, Deposit, From, Until, Id), its invariants, the 1500 rows limit and the defusing of texts are used unchanged. The header is **not** the same, and this was checked by probe (a fixture with `store:` instead of `chain:` and no `chain:` line is read as `problem: "header"` and is of kind `old`; with `format: chain` and `store:` it is still unreadable). `readHeader` (`priceCatalogHeader.ts`) returns null without a `chain` slug, `headerLines` always writes `chain: <slug|unknown>`, and `noteKind` (`chainNotes.ts`) sorts every marked note without `format: chain` as `old`. So the code PR changes all of these, and this ADR lists them so that the owner decides on the real size:

1. **Note kind.** A note carries `format: own` (new kind `own`, exactly that key and word) and `store: "<Name>"` (a quoted token, validated like `region`) and **no `chain:` line**. `noteKind` returns `own` for it. Because `old` is the kind the migration collects, trashes and refuses to write over, **migration (`readOld`, `chainOfOldNote`, the merge and the trash) must never touch an `own` note**, and `PriceCatalogs.update` must treat `own` as writable only for the store's own path. Test points: an own note with marker and without `format: chain` is not in `readOld`; a note called "Rewe Center" does not become REWE; `update` on an own note is "written", not "old".
2. **Header reader and writer.** `readHeader` accepts the `own` kind without `chain` and requires `store`; `headerLines` writes `format: own`, `store:` and `origin: flyer-pdf` (a value, a fixed token) and no `chain:`. `CatalogHeader` gets `store?` and `origin?` (`chain` stays for chain notes).
3. **`PriceCatalogs`.** `pathOf`/`fileOf` already take `{ name }` and need only the subfolder; `update` and `readTexts` take a chain source today. They are generalised to a **note ref** (a chain, or an own store by name) and `readTexts` also returns the own stores' notes, keyed by the store id, from the folder listing of the subfolder (it iterates `CHAINS` today).
4. **`chainPlanInput.ts`** reads those texts as the rows of the store the section names.
5. **Change events** (`isCatalogPath`) already cover the subfolder (path prefix).

The note is **plugin-owned, rewritten by every import** and says so in its banner line, like every prices note; the user's own rows stay in the price book of the Stores note, which the import never touches ("keep what the user maintains apart from what the plugin overwrites", ADR 0015).

- Only **offers** are written (a flyer has no regular prices). Facts only, at most 1500 rows, no images, as in ADR 0012. "Food only" is discussed in point 3.4.
- **A flyer or two at a time.** The format already has a `week` and a `preview`. The flyer whose days include today (or begin soonest) is the `week`, one that begins later is the `preview`. Importing a flyer with the same days as one in the note replaces its rows. A third distinct flyer, or one that has already ended, is refused with a message. Rows of a flyer that has ended are dropped by the next import. Nothing else is deleted: **the plugin never removes a note**; if the user deletes the section, the note stays and is ignored by the plan (no section, no candidate).
- A note that breaks an invariant is unreadable and treated as missing, as in ADR 0012; the user imports again.

### 3. How a flyer is picked and read

A dialog "Import flyer" on the own store (desktop and mobile):

1. **Pick the PDF** with the system file picker (a file input) or a PDF already in the vault. The PDF is **read, not stored**: its bytes stay in memory, `readPdfText` destroys the document in a `finally`, nothing is copied into the vault, cached or sent.
2. **Size and errors before and after loading.** `readPdfText` bounds pages (300) and items (120,000) only **after** pdf.js has the whole file in memory, so a byte limit must come first. **Before reading, the file's size is checked: above 100 MB (the cap `MAX_BINARY_BYTES` that Lidl's download has) the import is refused** ("Diese Datei ist zu groß (mehr als 100 MB)"); on a phone, above 40 MB the dialog first says that the device may run out of memory and asks to continue (the real limit is not measured: the memory test on a phone, backlog B2, is open and the 40 MB is a placeholder until it is run, so the code PR must not merge before that test). A PDF that pdf.js cannot open (password protected, encrypted, damaged: `getDocument` rejects) is caught and answered with "Dieses PDF ist passwortgeschützt oder beschädigt." and nothing is written; **no password is asked for and none is stored**. A flyer that reaches the page or item limit is **refused, not cut** ("Der Prospekt ist zu lang"), which needs a flag in the result of `readPdfText` (a small code change listed in the Consequences). A PDF without a text layer gives no items: "Dieses PDF hat keinen Text (Bildprospekt). Bildprospekte kommen später." and nothing is written.
3. **Find rows** with a generic reader in a new file (`src/flyerRows.ts`, pure, with fixtures written for the tests, no real flyer in the repository). The Lidl patterns that are tuned to Lidl (`VALID`, `PACK`, `UNIT`, see Context) are **extracted into a parameter set** that the Lidl code keeps as its first set, and a **broader set** is added for foreign flyers: validity in several printed forms ("gültig vom 1.12. bis 7.12.", "ab Montag, 1.12.", "bis 7.12."), pack with or without "Je" ("500 g", "je 250 g", "4 x 100 g"), unit price in the common printed forms ("1 kg = 3,98", "(1 l = 1,29)", "100 g = 0,99", "je kg 3,98"). The extraction is its own commit first, with **no change to what the Lidl tests expect** (they pass unchanged before and after); the broad set then has its own tests with self-written fixtures. The tile pairing is not reused as it is: a price is paired with the name block next to it only when the layout is unambiguous, and a tile that cannot be paired is **dropped and counted**, never guessed (the same rule as Lidl's `dropped`).
4. **The unit-price cross-check is an automatic filter before the review, and the review is the only food filter.** A row whose pack and printed unit price are both read must pass the check of `lidlRows.ts` (price divided by pack equals the unit price, 2 % plus a cent); a row that fails is **dropped and counted**. A row for which no unit price or no pack is found is not dropped, but is shown in the review **unticked** and marked "nicht geprüft"; rows that passed are ticked. Lidl's second rule (a strict "Je ..." plus origin-line layout for fresh produce) is **not** taken over: it is Lidl's layout. For **food only** (ADR 0012) there is **no reliable mechanism**: a keyword list would give false safety, and a unit price is printed on non-food too (detergent per litre). The protection is the review (the user unticks what is not food) and, behind it, the matching's precision guards of ADR 0012, which keep non-food rows from matching a food item, so a stray row costs space in the note and not a wrong plan. The ADR states this openly; open point 9 asks the owner.
5. **The user looks before anything is written.** The dialog lists the rows read (name, pack, price, check state; an unticked row is left out) and the count that was dropped. An own flyer has an unknown layout, so a wrong row cannot be caught by a test and must be caught by the user. Only the ticked rows are written, in **one write of the store's prices note**, only after "Save". (The Stores note is not written by "Save"; it is written only when the store is added, renamed or removed, each a separate action of the user.)
6. **Validity.** The days come from the flyer's own line (the printed dates have no year, so `validityDays` fits them to today, within three weeks). If no line is found or it is unclear, the dialog asks for **From** and **Until** (dates, required). With no valid range nothing is written. A range longer than 28 days is refused (a flyer is a week or two; this also bounds a typo).
7. **Ids** are stable (`catalogId` from the row's parts), so importing the same flyer twice writes the same rows.
8. **Untrusted input.** The PDF is data, never instructions (SECURITY.md): every text goes through the existing cell readers and `defuse`, lengths and counts are capped, prices must be plausible (`plausiblePrice`), and the pdf.js limits of `readPdfText` hold, behind the size check of point 2.

### 4. How these rows take part in the plan (ADR 0016)

An own store is a candidate through its section and its note, with the same rules as every chain:

- Its rows are **real offers** with `from..until`: they count only inside their days (ADR 0012), are matched like fetched rows, and are never estimates (ADR 0016 A2).
- **A9 / choice 4 applies unchanged.** An offer without a comparison price alone does not pull the store into a plan. A flyer-only store therefore wins a place only where the same item has a real regular price (or an estimate) elsewhere to compare with, or when the store is in the plan anyway. This is the owner's rule and is stated here so the consequence is not a surprise.
- Its offers are **not a source of estimates or comparison prices for other chains** (the sources of ADR 0016 choice 3 are named and do not include them), and an item the flyer does not list is "missing" at this store and counted with the stand-in of choice 6.
- The variants, "spart" and "km mehr" need no change. A store without a place has no distance and no route, as a hand store has today; the plan says so.
- **Code needed:** see point 2 (header, note kind, `PriceCatalogs`, `readTexts`) and `chainPlanInput.ts`, which must read the rows of the own stores' notes as the rows of the store the section names (today it reads notes per chain and hand rows from the price book).

### 5. What is written where (to be added to "What the plugin writes" in `docs/architecture.md` with the code, not before)

- **Stores note:** the section heading `## <Name>` and the line `- Own store:` of a store the user adds in the view (via `vault.process`, like the other store lines); a rename changes the heading and the store cell of that store's price book rows and renames the prices note (`fileManager.renameFile`); removing the store in the view removes the section as it does today and **leaves the prices note** (it is shown to the user as one to delete).
- **`Prices/Own stores/<Name>.md`:** created or rewritten by "Save" in the import dialog, through `PriceCatalogs.update` generalised to a note ref (point 2; never over a note without the plugin marker, never over a chain's note, which is in another folder).
- **Nothing else.** No `data.json` key, no setting for the content, no record of the PDF's name or path (it may hold private words).

### 6. Privacy and network

- **No request, no account, no paid service.** Picking, reading and matching are offline. The README list "Network use, accounts and privacy" gets **no new entry**; the code PR says in the README that importing a flyer sends nothing.
- The PDF and its text are not stored, logged, or put into `data.json`; the note holds only the rows the user ticked. No flyer, picture or text of a flyer goes into this repository (tests use self-written fixtures).
- Responsibility for the flyer's content and for using it lies with the user, who brings it himself; the plugin fetches nothing from the store (compare ADR 0016 A7: "the user is responsible for it himself").
- **Image flyers later** ("through the user's own AI", ADR 0005, ADR 0011 for the stage-2 pattern): a separate ADR. It would send the page images to the user's own AI, a new notice and a new README line, and would write into the same note with `origin: flyer-ai`. Nothing here prepares or blocks it, except that `origin` is a value, not a flag.

## Choices by the Engineer (pending the owner's confirmation)

1. Own store as a section with `- Own store: yes`, not a setting list (follows ADR 0015 point 4).
2. Rows in `Prices/Own stores/<Name>.md`: the chain table with its own header kind (`format: own`, `store`, `origin`), found by name only, no link line, not in the price book of the Stores note (the price book is the user's and would hold hundreds of plugin rows that the next import must replace).
3. Offers only; one current and one coming flyer at most; same days replace; ended flyers drop at the next import; the plugin deletes no note.
4. A generic reader: Lidl's patterns extracted into a parameter set (no change for Lidl), a broader set for foreign flyers, the unit-price cross-check as an automatic filter, **a review step** (the only food filter).
5. Validity from the flyer's line when clear, else typed by the user; at most 28 days; no year guessing beyond three weeks of today.
6. Name rule: not a chain's name, not a name in use; an own store whose name later becomes a chain's is parked with a warning, never merged.
7. No search, fetch or automatic action for an own store; no place lookup (typed by hand).
8. No source of estimates from own flyers.
9. Size cap 100 MB before reading, a clear message for protected or damaged PDFs, a flyer over the page or item limit refused.

## Open points for the owner (each with a recommendation)

1. **Review step before saving.** Recommendation: yes, always (point 3.4). The alternative, writing every row read and showing the count, is faster but a wrong price of a foreign layout then reaches the plan unseen.
2. **Where the rows live.** Recommendation: the store's own prices note (point 2). The alternative is the price book of the Stores note with Source `flyer`, which needs no new code path but mixes plugin rows into the user's table.
3. **Two flyers per store (current and coming).** Recommendation: yes, as the note format already has both. Alternative: one flyer, each import replaces everything.
4. **Maximum length of a flyer.** Recommendation: 28 days. Say if you want shorter (14) or none.
5. **Own store with only offers.** Under A9 it rarely enters a plan alone. Recommendation: keep A9 as decided and accept it. Alternative: let a flyer-only own store count its offers as comparison for itself, which would break A9's meaning for chains too.
6. **Removing a store.** Recommendation: the plugin leaves the prices note and says so. Alternative: offer "Delete prices too" with a confirmation (trash through `fileManager.trashFile`).
7. **Name of the dialog and menu entries** (German: "Eigenen Laden hinzufügen", "Prospekt importieren"). Recommendation: as written.
8. **Image flyers** after this ADR: recommendation, its own ADR when the owner wants it, not part of the code PR of this one.
9. **Food only.** There is no automatic food filter for a foreign flyer (point 3.4); the review is it. Recommendation: accept that. Alternative: drop all rows without a passing unit-price check, which is stricter but loses fresh produce sold by the piece.
10. **Size cap.** Recommendation: 100 MB hard, and a warning above 40 MB on a phone, with the 40 MB set after the phone memory test (B2). Say if you want a lower hard cap.

## Consequences

- No code changes with this ADR; the code follows in its own pull request(s) after the owner answers: the store view entry, `src/flyerRows.ts` with the shared helpers extracted from the Lidl code, the import dialog, the header and note-kind changes of point 2 (`priceCatalogHeader.ts`, `chainNotes.ts`, `PriceCatalogs`, `chainPlanInput.ts`) with their tests, a flag in the result of `readPdfText` for a read that hit the page or item limit, tests with self-written fixtures, and the entries in `docs/architecture.md` (module table, "What the plugin writes") and the user guide.
- ADR 0015 point 5 and its "left to the ADR of issue #414" line, and ADR 0016 A7 ("a separate issue") now point here.
- Nothing in ADR 0012's rules is superseded. The notes per chain keep their rules; the own store's note follows the same table invariants; its header differs (point 2) and is a new kind, so the header reader and writer change.

## Alternatives

- **Rows in `Prices/<Name>.md` next to the chains' notes.** Rejected: a later chain of the same name would share the file name and overwrite it.
- **A `- Prices:` link line next to the name lookup.** Rejected: two ways to find one note.
- **Rows in the Stores note's price book.** Simple, no new reader; rejected as the default for the reason in open point 2.
- **Parse with the Lidl reader as it is.** Rejected: its pairing is tuned to one layout and fails quietly on others.
- **Write all rows without a review.** Rejected for the same reason, open to the owner (point 1).
- **A hosted service or a fetch of the flyer by address.** Rejected: the owner's decision is that the user brings the PDF, and a fetch would be a request the user did not start.
