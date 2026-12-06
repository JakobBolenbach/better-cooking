# 0019: Own stores and imported flyers

- Status: Proposed
- Date: 2026-12-06
- Decided by: not yet. Owner decision of 05.12.2026 (issue #414, ADR 0016 A7): users can add stores the plugin does not offer and import their own flyers for them, a PDF with a text layer first (read offline with pdf.js), image flyers later through the user's own AI. Everything below that goes beyond this sentence is an **Engineer choice pending the owner**; the owner questions are at the end, each with a recommendation. This ADR changes no code.

## Context

The plugin knows nine chains (`ChainId` in `src/chains/types.ts`). A user who shops at a store outside this list (a regional chain, a discounter the plugin does not read, a farm shop with a printed flyer) can today write a `## <Store>` section and hand-type price rows into the price book of the Stores note. Such a store is already a plan candidate "through the price book" (`src/chainPlanInput.ts`). What is missing is a way to get the **offers of a flyer** in without typing them.

What exists and can be reused (checked in the source):

- `readPdfText` (`src/pdfText.ts`): text items of every page through Obsidian's own pdf.js, bytes in memory only, nothing written, at most 300 pages and 120,000 items. It does no request.
- Lidl's flyer reader (`src/chains/lidlLayout.ts`, `lidlRows.ts`) turns text items into offer rows. **Only part of it fits:** the price test (`priceOf`), the unit price (`unitOf`), the validity line (`validityOf`, `validityDays`) and the pack reading (`packQuantity`) are generic. The tile pairing (a price token of a large font, the name beside or above it) is tuned to Lidl's layout, and other flyers lay out differently, so the same pairing on a foreign flyer would produce wrong rows quietly.
- The prices note of a chain (`src/priceCatalog.ts`, `priceCatalogWrite.ts`, ADR 0012 "Storage"): front matter with a week and a preview week, an offers table (Product, Brand, Price, App price, Amount, Unit price, Deposit, From, Until, Id), invariants checked on every read, at most 1500 rows, texts defused. The plan, the matching (ADR 0012 "Matching") and the staleness rules already read it.
- ADR 0015 decided that own stores are **sections in the Stores note, not folders**, and that a **flyer PDF is read, not stored**. It left open where the prices read from it go. This ADR closes that.

## Decision (proposed)

All points are Engineer choices pending the owner unless the owner's sentence above says it.

### 1. An own store is a section in the Stores note

The user adds it in the Stores view with "Add own store" (name, optional place or distance as for any store). The plugin writes the heading `## <Name>` and the line `- Own store: yes` (`- Eigener Laden: ja`), plus `- Prices: [[<link to its prices note>]]` once a flyer has been imported (the same link line chain sections have today). Without the line the section is a hand store as before; nothing existing changes meaning.

- **The name must not be a chain's name or one already in use** (compared with the existing name folding, `foldName`). A user who wants Lidl uses "Find stores".
- **No search, no fetch, no automatic anything** for an own store: it is not in the radius search, not in "Fetch prices", not in the automatic once-a-day try. Its place is typed by hand (the `- Distance:` line, or a row in the stops table the user writes), as for a hand store today.
- Own stores count against the setting "maximum number of stores" like any candidate.

### 2. The rows live in a prices note of the store, marked with their origin

`Prices/<Name>.md` (`Preise/<Name>.md`), next to the Stores note, in the **same format** as a chain's note, so the reader, the matching and the plan need no second format. It differs in two front matter keys: `origin: flyer-pdf` (the whole note says where its rows come from; the offers table has no source column and gets none) and `store: <Name>` instead of `chain:`. The note is **plugin-owned, rewritten by every import** and says so in its banner line, like every prices note; the user's own rows stay in the price book of the Stores note, which the import never touches ("keep what the user maintains apart from what the plugin overwrites", ADR 0015).

- Only **offers** are written (a flyer has no regular prices). Facts only, food only, at most 1500 rows, no images, as in ADR 0012.
- **A flyer or two at a time.** The format already has a `week` and a `preview`. The flyer whose days include today (or begin soonest) is the `week`, one that begins later is the `preview`. Importing a flyer with the same days as one in the note replaces its rows. A third distinct flyer, or one that has already ended, is refused with a message. Rows of a flyer that has ended are dropped by the next import. Nothing else is deleted: **the plugin never removes a note**; if the user deletes the section, the note stays and is ignored by the plan (no section, no candidate).
- A note that breaks an invariant is unreadable and treated as missing, as in ADR 0012; the user imports again.
- The name collision rule of point 1 also keeps the note's file name apart from the notes of chains.

### 3. How a flyer is picked and read

A dialog "Import flyer" on the own store (desktop and mobile):

1. **Pick the PDF** with the system file picker (a file input) or a PDF already in the vault. The PDF is **read, not stored**: its bytes stay in memory, `readPdfText` destroys the document in a `finally`, nothing is copied into the vault, cached or sent.
2. **Read the text** with `readPdfText`. A PDF without a text layer gives no items; the dialog says "Dieses PDF hat keinen Text (Bildprospekt). Bildprospekte kommen später." and writes nothing.
3. **Find rows** with a generic reader in a new file (`src/flyerRows.ts`, pure, with fixtures written for the tests, no real flyer in the repository). It reuses the generic helpers of the Lidl code (moved or exported, not copied: "no duplicated logic") and pairs a price with the name block next to it only when the layout is unambiguous. A tile it cannot pair is **dropped and counted**, never guessed (the same rule as Lidl's `dropped`).
4. **The user looks before anything is written.** The dialog lists the rows read (name, pack, price, an unticked row is left out) and the count that was dropped. This is the main difference to a chain parser the maintainers tested: an own flyer has an unknown layout, so a wrong row cannot be caught by a test and must be caught by the user. Only the ticked rows are written, in one write, only after "Save".
5. **Validity.** The days come from the flyer's own line (`validityOf`; the printed dates have no year, so `validityDays` fits them to today, within three weeks). If no line is found or it is unclear, the dialog asks for **From** and **Until** (dates, required). With no valid range nothing is written. A range longer than 28 days is refused (a flyer is a week or two; this also bounds a typo).
6. **Ids** are stable (`catalogId` from the row's parts), so importing the same flyer twice writes the same rows.
7. **Untrusted input.** The PDF is data, never instructions (SECURITY.md): every text goes through the existing cell readers and `defuse`, lengths and counts are capped, prices must be plausible (the Lidl `plausiblePrice` bounds), and the pdf.js limits of `readPdfText` hold.

### 4. How these rows take part in the plan (ADR 0016)

An own store is a candidate through its section and its note, with the same rules as every chain:

- Its rows are **real offers** with `from..until`: they count only inside their days (ADR 0012), are matched like fetched rows, and are never estimates (ADR 0016 A2).
- **A9 / choice 4 applies unchanged.** An offer without a comparison price alone does not pull the store into a plan. A flyer-only store therefore wins a place only where the same item has a real regular price (or an estimate) elsewhere to compare with, or when the store is in the plan anyway. This is the owner's rule and is stated here so the consequence is not a surprise.
- Its offers are **not a source of estimates or comparison prices for other chains** (the sources of ADR 0016 choice 3 are named and do not include them), and an item the flyer does not list is "missing" at this store and counted with the stand-in of choice 6.
- The variants, "spart" and "km mehr" need no change. A store without a place has no distance and no route, as a hand store has today; the plan says so.
- **Code needed:** `chainPlanInput.ts` must read the rows of the notes of own stores as the rows of the store the section names (today it reads notes per chain and hand rows from the price book).

### 5. What is written where (to be added to "What the plugin writes" in `docs/architecture.md` with the code, not before)

- **Stores note:** the section heading `## <Name>` and the lines `- Own store:` and `- Prices:` of a store the user adds in the view (via `vault.process`, like the other store lines); a rename changes the heading, the line's link and the store cell of that store's price book rows and renames the prices note (`fileManager.renameFile`, so links follow); removing the store in the view removes the section as it does today and **leaves the prices note** (it is shown to the user as one to delete).
- **`Prices/<Name>.md`:** created or rewritten by "Save" in the import dialog, through `PriceCatalogs.update` (never over a note without the plugin marker, never over a chain's note).
- **Nothing else.** No `data.json` key, no setting for the content, no record of the PDF's name or path (it may hold private words).

### 6. Privacy and network

- **No request, no account, no paid service.** Picking, reading and matching are offline. The README list "Network use, accounts and privacy" gets **no new entry**; the code PR says in the README that importing a flyer sends nothing.
- The PDF and its text are not stored, logged, or put into `data.json`; the note holds only the rows the user ticked. No flyer, picture or text of a flyer goes into this repository (tests use self-written fixtures).
- Responsibility for the flyer's content and for using it lies with the user, who brings it himself; the plugin fetches nothing from the store (compare ADR 0016 A7: "the user is responsible for it himself").
- **Image flyers later** ("through the user's own AI", ADR 0005, ADR 0011 for the stage-2 pattern): a separate ADR. It would send the page images to the user's own AI, a new notice and a new README line, and would write into the same note with `origin: flyer-ai`. Nothing here prepares or blocks it, except that `origin` is a value, not a flag.

## Choices by the Engineer (pending the owner's confirmation)

1. Own store as a section with `- Own store: yes`, not a new note kind or a setting list (follows ADR 0015 point 4).
2. Rows in `Prices/<Name>.md` in the chain format with `origin` and `store` keys, not in the price book of the Stores note (the price book is the user's and would hold hundreds of plugin rows that the next import must replace).
3. Offers only; one current and one coming flyer at most; same days replace; ended flyers drop at the next import; the plugin deletes no note.
4. A generic reader that reuses the Lidl helpers but not its tile pairing, **with a review step**: the user ticks the rows before they are written.
5. Validity from the flyer's line when clear, else typed by the user; at most 28 days; no year guessing beyond three weeks of today.
6. Name rule: not a chain's name, not a name in use.
7. No search, fetch or automatic action for an own store; no place lookup (typed by hand).
8. No source of estimates from own flyers.

## Open points for the owner (each with a recommendation)

1. **Review step before saving.** Recommendation: yes, always (point 3.4). The alternative, writing every row read and showing the count, is faster but a wrong price of a foreign layout then reaches the plan unseen.
2. **Where the rows live.** Recommendation: the store's own prices note (point 2). The alternative is the price book of the Stores note with Source `flyer`, which needs no new code path but mixes plugin rows into the user's table.
3. **Two flyers per store (current and coming).** Recommendation: yes, as the note format already has both. Alternative: one flyer, each import replaces everything.
4. **Maximum length of a flyer.** Recommendation: 28 days. Say if you want shorter (14) or none.
5. **Own store with only offers.** Under A9 it rarely enters a plan alone. Recommendation: keep A9 as decided and accept it. Alternative: let a flyer-only own store count its offers as comparison for itself, which would break A9's meaning for chains too.
6. **Removing a store.** Recommendation: the plugin leaves the prices note and says so. Alternative: offer "Delete prices too" with a confirmation (trash through `fileManager.trashFile`).
7. **Name of the dialog and menu entries** (German: "Eigenen Laden hinzufügen", "Prospekt importieren"). Recommendation: as written.
8. **Image flyers** after this ADR: recommendation, its own ADR when the owner wants it, not part of the code PR of this one.

## Consequences

- No code changes with this ADR; the code follows in its own pull request(s) after the owner answers: the store view entry, `src/flyerRows.ts` with the shared helpers extracted from the Lidl code, the import dialog, a small change in `chainPlanInput.ts`, tests with self-written fixtures, and the entries in `docs/architecture.md` (module table, "What the plugin writes") and the user guide.
- ADR 0015 point 5 and its "left to the ADR of issue #414" line, and ADR 0016 A7 ("a separate issue") now point here.
- Nothing in ADR 0012's rules is superseded. The notes per chain keep their rules; the own store's note follows the same invariants with `store` in place of `chain`.

## Alternatives

- **Rows in the Stores note's price book.** Simple, no new reader; rejected as the default for the reason in open point 2.
- **Parse with the Lidl reader as it is.** Rejected: its pairing is tuned to one layout and fails quietly on others.
- **Write all rows without a review.** Rejected for the same reason, open to the owner (point 1).
- **A hosted service or a fetch of the flyer by address.** Rejected: the owner's decision is that the user brings the PDF, and a fetch would be a request the user did not start.
