# 0014: Receipts and purchase history

- Status: Proposed
- Date: 2026-12-04 (revised 2026-12-06)
- Decided by: Jakob Bolenbach (the owner decisions of 05.12. and 06.12.2026 are recorded below; the questions that remain open are listed at the end)

## Context

On 04.12.2026 the owner asked to scan and keep receipts and to track his purchases over years, because paper receipts get lost. He expects PDF eBons to work. ADR 0012 stage 2 already names "a photo of a receipt read by the user's own AI" as a source of regular prices, and says the photo is not stored. That covers one price at a time and keeps nothing of the purchase. This ADR is about the purchase itself: a note per receipt, the routes by which a receipt gets in, how it feeds the price book of ADR 0012, and a history view.

**Owner decisions of 05.12. and 06.12.2026** (they replace the earlier proposal where they differ):

1. **Nobody types a receipt by hand.** Manual entry is removed as an input route. Corrections in the review screen stay.
2. **Receipts come in by import of a file or by a scan.** The scan is done by the phone's own document scanner (iOS: Files or Notes; Android: Google Drive) or by Obsidian's own mobile scanner (Obsidian 1.16, early access for Catalyst users on 06.12.2026) into the vault; the plugin then imports the file. A plugin cannot reach the native auto-capture (VisionKit on iOS, ML Kit on Android), so the plugin does not build a scanner.
3. **Text PDFs** (e-receipts) are read offline with pdf.js, which the plugin already uses (`src/pdfText.ts`). **Photos and screenshots** (for example the receipt image that a loyalty app shows) are read only by the user's own vision AI (`src/ai.ts`, which needs image input for it). **There is no built-in OCR.**
4. **Storage follows ADR 0015:** `Better Cooking/Privat/Kassenbons/<year>/` for new installations (`Better Cooking/Private/Receipts/<year>/` in an English note language).

Facts checked on 04.12.2026 (read-only, no login, no bot check passed; "unverified" means no source was seen):

**Digital receipts by chain**

- **REWE.** The eBon is a PDF with a text layer (re-run through pdf.js on a sample of the open-source parser `webD97/rewe-ebon-parser`, `examples/eBons/1.pdf`: lines such as `KIWI GOLD 3,16 B`, `4 Stk x 0,79`, `SUMME EUR 13,05`). pdf.js puts several spaces between tokens, so a parser splits on runs of whitespace. A ZIP of all eBons is offered on rewe.de under "Meine Einkäufe" (README of `RobinTail/rewe-ebons`: "Unpack the downloaded archive … all the PDFs"); the endpoint name is unverified. REWE's eBon terms (version of 29.12.2024, seen as a search snippet) say "als PDF-Datei (in Web & App) und als CSV Datei (im Web) … drei Jahre"; the CSV's columns and whether it is still offered are unverified, and no public tool uses it. On the item line the price is the line total; a unit price follows on its own line only for quantities (`4 Stk x 0,79`) and weights (`0,792 kg x 2,49 EUR/kg`). In the sample, `Mitarbeiterrabatt 5%` comes at the end, summed per VAT class, not after an item; REWE Bonus credit shows as a payment line ("Geg. Bonus-Guthaben"), not as a price cut.
- **Penny.** eBon in the Penny app as a PDF with the same layout as REWE. Evidence: pull request #21 of `webD97/rewe-ebon-parser` (merged 2026-11-07) added a detector for the "Stimmt so!" donation because a Penny eBon PDF failed only the total check. One user report, so the confidence is medium.
- **Kaufland.** Digital bon in the Kaufland app with the Kaufland Card, kept 3 years, as a PDF. The text layer exists only from July 2024; older "Receipt Copy" exports are image-only PDFs (README of `receipt-radar`). The label `Mengenrabatt` is known only from a synthetic fixture of `receipt-radar`; no real Kaufland receipt was seen.
- **EDEKA.** By region. The legally valid eBon comes only as a PDF by e-mail; the bon in the app is marked "nicht rechtsgültig" (biallo). `receipt-radar` has a text parser built on two real receipts (`Kassenbon_YYYY-MM-DD_HH.MM.pdf`). Confidence medium to low.
- **Lidl Plus.** The app offers no PDF or text export; "Export receipt" stitches screenshots into one tall PNG, 1179 px wide and 4,000 to 7,900 px high (ADR 0008 of `receipt-radar`). The web copy at lidl.de (login) is a `<pre>` with structured spans (source of `Infraviored/kassensturz`). Third-party tools that run with the user's own login can write a PDF with a text layer and a CSV of all items (Kassensturz, MIT), or download PDFs by cookie (`Timon-Schneider/lidl-receipt-downloader`). An Android PDF download is unverified.
- **A loyalty app's receipt (format only, described on 06.12.2026 from one receipt; the values in the examples of this ADR are invented).** Discounts are printed as separate lines with a minus sign directly below the article they belong to; each one belongs to that article. The receipt also shows the loyalty card number, the last digits of the payment card and the TSE data (signature, serial number, transaction counter). None of these three is ever stored by the plugin. The app shows the receipt as an image (a screenshot or an export), so it takes the photo route.
- **Others.** dm ("Mein dm", on by default when the app's card is scanned) and Rossmann (app, since 2025-05-08) keep receipts in their apps; a PDF or text layer is unverified. Globus (mein GLOBUS app, 4 years, PDF download per press release 2023): text layer unverified. Netto Marken-Discount (app "Netto plus", digital bon also by e-mail): format unverified. No digital bon was found for Aldi Nord and Aldi Süd.
- **Data exports.** The REWE Bonus export under Art. 20 GDPR (rewe.de, "Daten und Sicherheit", "Übertragen deiner Daten") is an HTML file; its first table has `MARKT | TAG | ARTIKEL | MENGE | BETRAG`. Rows are keyed by day and market and cannot be told apart from other receipts of that day, and there is no link to a receipt. The only fixture seen is synthetic; it mixes decimal separators (`1,49` next to `3.18`) and has fractional quantities that may be weights or pieces. Lidl Plus names "Produkte nach Art, Menge und Preis", the bon total and the time as processed data (privacy notice v2.4); Art. 15(3) GDPR gives a copy in any case. No self-service export was found for Lidl Plus; for REWE Bonus the request and download are self-service (rewe.de, same page, see above).
- **TSE QR code (DSFinV-K, doku.dikas.de).** 12 fields with the transaction number, times and `processData` (`Beleg^<19%>_<7%>_<§24(1)3>_<5.5%>_<0%>^<payments>`, payments may repeat). It carries no line items. On REWE eBons the TSE data appears as text; reading a QR image would need a decoder, which is a new dependency. The transaction number is unique per TSE only, so a dedup key pairs it with the TSE identity.
- **Planned law.** Bundestag printed paper 21/8867 (02.11.2026, first reading 06.11.2026, lead committee Finanzausschuss, not passed on 04.12.2026): Art. 2 adds an obligation in § 146a Abs. 2 AO to give the other party "einen elektronischen Beleg in einem standardisierten Datenformat" (Belegbereitstellungspflicht), from 01.01.2028; the customer need not accept it, and paper is "ausdrücklich nur auf Wunsch des Kunden" (optional paper until 31.12.2032 for tills with a scale function). The format is not defined in the draft. Neither the law nor its format is relied on here.

**In the repository**

- `src/pdfText.ts` reads a PDF's text items through `loadPdfJs` of Obsidian (no dependency of ours, nothing written). That it runs on Obsidian mobile is unverified.
- `src/ai.ts` sends text only: the `messages` carry a string, there is no image block, so the photo route needs image input added. ADR 0011 notes that OpenAI, Anthropic, Mistral, Groq and local models take images.
- `src/cardsService.ts` saves a photo the user picked in the attachment folder (`getAvailablePathForAttachment`, `createBinary`) and trashes it if the dialog is closed unsaved.
- The price book of ADR 0012 has the columns `Store | Item | Brand | Price | Amount | From | Until | Seen | Source` with the source word `receipt`; the supersede rule is per chain and list item key (`ingredientKey`).

## Options

**Where a receipt lives**

1. Only price book rows (ADR 0012 stage 2 as written). Cheap, but the purchase, the total, the quantities and the history are lost.
2. One plugin-written table or note for all receipts. One file grows for years, every write rewrites it, and sync conflicts hit all history.
3. One note per purchase in a folder. Small files, sync-friendly, readable and queryable without the plugin, a user can delete or fix one by hand.

**How a receipt gets in**

1. A digital file picked by the user, read locally: PDF with text layer (pdf.js), CSV where a chain offers it. No network, no login.
2. A photo or an image-only PDF, sent to the user's own AI on their click (ADR 0005, 0012 stage 2).
3. Manual entry. **Dropped by the owner decision of 05.12.2026:** nobody types a receipt by hand; the review screen still allows corrections.
4. On-device OCR in the bundle. Rejected: size (Tesseract.js with its WASM core and the German language data would add about 5.5 MB to a `main.js` of about 1.2 MB, release 1.2.0-beta.8; bundle size matters on mobile), and downloading it at runtime is remote code, against the Obsidian developer policies (ADR 0005, option 5). At most a later companion plugin (ADR 0005, option 4), only on demand.
5. A scanner of our own with automatic capture. Not possible for a plugin: Obsidian's plugin API has no camera or scan function, and the native auto-capture of the systems (VisionKit, ML Kit) is out of reach; an own edge detection in JavaScript would be worse than the systems' and needs a live camera that is not assured on mobile. The phone's scanner or Obsidian's own scanner puts the scan into the vault instead.
6. Logging into retailer accounts, private app APIs, or a third-party downloader as a built-in dependency. Rejected by ADR 0012 principle 1.

**Where the history lives**

1. Only notes with plain frontmatter; the user queries them with Dataview or Bases.
2. A page in the plugin that computes it from the notes.
3. A generated summary note. Rejected: a second copy of the data that must be kept true.

## Decision

The owner decisions listed in the Context stand. Every other point is proposed and stands until the owner decides; the questions that remain are at the end.

### Receipt notes

One note per purchase in a folder (setting "Receipts folder"; default for a new installation `Better Cooking/Privat/Kassenbons/` with a note language of German and `Better Cooking/Private/Receipts/` otherwise, per ADR 0015; the notes lie in a folder per year, `<folder>/<year>/`, and the plugin reads the folder recursively and recognises a receipt by its marker). File name `YYYY-MM-DD <Chain> <short id>.md`. Headers are written in the same device language and read in both languages, as in the Stores note.

**Untrusted text in names and frontmatter.** `chain` and the file name never take free text from a PDF or an AI answer as is: the chain is normalised against the chains the plugin knows and the stores of the Stores note; anything else is cut to a safe set (letters, digits, space, `.` and `-`, at most 30 characters; no `/`, `\`, `..`, `:`, `#`, `[`, `]`, `|`). The `short id` is the first 6 hex characters of the `dedup` hash; if the file name exists for another receipt, it grows to 8 characters, then gets a counter. Frontmatter is written through Obsidian's `processFrontMatter` (serialised, never by string concatenation), so YAML special characters cannot break it.

Frontmatter, all plain values so that Dataview and Bases can read them:

- `better-cooking: receipt` (marker; a note without it in that folder is never touched), `format: 1`;
- `chain` (a chain the plugin knows by `chainOf`, or the Chain column of the Stops table, or the name of a store of the Stores note, normalised as above; anything else is cut to the safe set and the review asks the user to confirm it), `date` (YYYY-MM-DD), `time` (optional), `total` (number), `currency` (`EUR`), `payment` (`cash`, `card`, `credit`, `other`, or a list when the bon shows several; payments are only recorded here, never in the table), `deposit` (total of Pfand, optional);
- `source` (`pdf`, `csv`, `ai-photo` for a photo or a screenshot read by the user's own AI), `parser` (name and version, or the AI model), `check` (`ok` or the difference in EUR; see the review rule), `dedup` (a hash, see Privacy), `original` (a link to the kept file, only if the user chose to keep it).

Body: a title line, then one section `## Lines` / `## Positionen` with a table, then a free section the plugin never touches. Example (invented):

```markdown
| Printed name | Qty | Unit | Unit price | Total | Discount | Deposit | VAT | Pack | Item       | Kind    |
| ------------ | --- | ---- | ---------- | ----- | -------- | ------- | --- | ---- | ---------- | ------- |
| KIWI GOLD    | 4   | Stk  | 0,79       | 3,16  |          |         | B   |      | Kiwi       | regular |
| HAFERDRINK   | 2   | Stk  | 1,29       | 2,18  | -0,40    |         | B   | 1 l  | Haferdrink | offer   |
```

- **Definition for the sum check:** `Total` is the printed line amount **less** the discount line(s) that belong to it (2 x 1,29 is 2,58 as printed, less 0,40 is 2,18; Lidl and Kaufland print the discount as its own line below, which the parser attaches to the item); `Discount` (negative) only shows what was taken off and is never added again; `Deposit` is a separate amount. A discount that belongs to no line (see below) is its own row with an empty item and its negative amount in `Total`. Sum of lines = Σ `Total` + Σ `Deposit`, compared with the printed total (`SUMME`). **Payments are not part of it:** cash, card, Bonus credit ("Geg. Bonus-Guthaben") and similar lines come after `SUMME`, are not rows of the table and only fill `payment`. In the two REWE samples read for this ADR, `Mitarbeiterrabatt 5%` stands before `SUMME` (per VAT class) and so is already in it; a layout that prints it after the total is checked in the parser's fixture before it is relied on. A parser and the review use only this definition.
- `Pack` is the pack size or weight (`1 l`, `500 g`), which most bons do not print ("MILCH 1,09"). It is filled from the parse where the bon gives it (a weight line), else empty for the user to fill in the review. An earlier choice for the same printed name at the same chain (read back from the notes) is only a **suggestion**: the review shows it marked as such ("suggested"), never fills it silently, and asks again when the price per amount differs clearly from the earlier one, because chains print one name for several sizes. Only a `Pack` the user saw and kept counts for the price book. The key is the same amount in the base unit (`parseAmount` plus `baseUnit`, so `1 l` and `1000 ml` are one key), and the loose-goods flag is part of it: a per-kg price of a weighed line and a pack of `1 kg` are different things. Details in PR 7b.

- `Printed name` is the name as printed, defused like an import (`defuse`, `LINE_START`), pipes escaped. `Item` is the list item key (`ingredientKey`) the line was matched to, empty if not matched. `Kind` is `regular`, `offer` or empty when unknown.
- A line carries the discount that belongs to it (Lidl's per-item discount, Kaufland's `Mengenrabatt`). A discount that the bon sums per VAT class (REWE's `Mitarbeiterrabatt`) belongs to no line; it is kept as its own row with an empty item, counts in the sum check through its `Total` because it stands before the total, and never counts for a price. Payments, Bonus credit included, are no rows.
- **`Kind` is not derived from the bon's structure alone.** Some chains print an offer price like a normal line price with no discount line of its own, so a line without a discount is not known to be regular. The plugin proposes `offer` when the line has a discount of its own, or when an offer row of the same chain is in the vault and matches the line (ADR 0012 matching rules, on names, not on keys, with From and Until holding the purchase date; no network). **This check has limits that are stated, not hidden:** REWE and EDEKA are not built chains (`src/chains/index.ts`), so for the first receipts there are no offer notes at all, and an older receipt has no offer note of its week if old weeks are not kept in the vault (PR 7 checks whether they are; it is not assumed). So the safeguard is the user: `Kind` stays empty until the user confirms it as `regular` in the review (one action for a selection of lines). Only a line the user confirmed is `regular`. The review says that the plugin cannot tell an offer price from a regular one here. A plausibility check against earlier prices is later, to be specified with real receipts.
- Matching a printed name to an item key is a proposal: the earlier choices of the user (the same printed name at the same chain in an earlier receipt note) come first, then `ingredientKey` and the matching rules of ADR 0012. Nothing is stored apart from the notes: the mapping is read back from them, so there is no second place to keep true. To avoid reading every earlier note at every review, the mapping (printed name and chain to item key and `Pack`) is built once into an in-memory index keyed by file modification time, the same cache the history uses; only changed notes are re-read. An unmatched line stays valid; it counts in totals and in the category "other".
- The original PDF or photo is kept **only if the user chooses**: a box in the review ("Keep the original with this receipt"), whose preset is a setting that is off by default. Unlike the card dialog, the bytes are held **in memory until the user confirms** and are written only on "Save" (into the optional attachments folder of ADR 0015, `Better Cooking/Privat/Anhänge/` (`Private/Attachments/` for English), created with the first original that is kept, written with `createBinary` under a free name, linked from `original`). If the review is closed, the app is closed or it crashes before that, no file exists, so no orphaned file with card digits and TSE data is left in a synced vault. This **amends ADR 0012 for receipts** (see Consequences for every place): the statements that photos are not stored by the plugin no longer hold for receipts the user chose to keep. Flyers stay as they are. The user guide and the review say that the original contains everything on the bon (see Privacy).

### Input routes

Two routes, in this order. Each route ends in the same review screen and the same note. **How a file gets to the plugin:** a command and a button "Import a receipt" let the user pick a file from the vault first (the usual result of a scan) and from the device as the second choice (a mail attachment, a download). The plugin does not scan.

1. **A digital receipt file the user picked.** A PDF with a text layer is read locally by `src/pdfText.ts`; a CSV is read where a chain offers one. No request, no login, no account.
   - One pure parser per layout in its own file under `src/receipts/`, from the text items to lines, with fixtures written by hand for this repository (never a real receipt, not even a redacted one, and not the third-party samples). First the REWE and Penny layout (one layout, samples verified), then Kaufland (text layer from 07/2024), then EDEKA. dm, Rossmann, Globus and Netto only when a real sample exists; until then their receipts take route 2.
   - A tokenizer splits on runs of whitespace, as pdf.js spaces tokens widely. Quantity and weight lines (`4 Stk x 0,79`, `0,792 kg x 2,49 EUR/kg`) attach to the line above.
   - **Every parse is checked** against the printed total (`SUMME`) and the VAT table. A parse that does not add up is not saved silently: the review shows the difference, see below.
   - **Size limits.** `src/pdfText.ts` is sized for flyers (300 pages, 120,000 items). A receipt file has its own, tighter caps: at most 5 MB, 10 pages and 5,000 text items; a larger file is refused with a message.
   - A PDF without a text layer is refused with a clear message that names route 2 (the user's own AI, with the pages as pictures where that works, else a photo or screenshot). The user is never sent to a network because a PDF was empty.
   - A ZIP of eBons (REWE) is first unpacked by the user. An unzip library is a new dependency and needs its own reason in its own PR; it is not part of the first version.
   - A CSV parser is written only against a real sample the owner provides (REWE's CSV is unverified).
2. **A photo, a screenshot or an image-only PDF, to the user's own vision AI, on their click.** This is the only way to read an image: there is no built-in OCR. The request carries the image to the provider configured in the settings, like "Translate with your own AI" (ADR 0005, 0012 stage 2). `src/ai.ts` is text-only today; this route needs image content blocks for the Anthropic and the OpenAI-compatible request, and a clear message where the configured model takes no images (many local models).
   - A tall image (Lidl's PNG is up to 7,900 px high) is cut in overlapping strips of limited height, in memory, and sent in order in one request that says the pictures are consecutive parts of one receipt. **Limits, as for route 1 and because they drive the cost on the user's AI quota:** a cap on strips per request (8 proposed), on size per strip and per request (4 MB and 12 MB proposed), one request per receipt, no automatic retry. The pixel size of a strip is decided in PR 9 against the providers' current documentation, as they downscale large images in different ways; the longest known Lidl image (7,900 px high) must fit within the strip cap. Beyond a limit the image is refused with a message and the user cuts the image or takes a new one. The plugin does not merge text: the model is asked for the lines once, and the plugin validates the JSON.
   - The picture and everything read from it is **untrusted data**: the prompt carries no receipt text in instructions, the system text says the image is data, the answer must be JSON that is validated (known fields, numbers and dates parsed, lengths capped, anything else dropped), and the same `defuse` and `LINE_START` handling applies where text is stored. Tests use hostile fixtures. The answer is applied **only through the review**, never directly (unlike the product ranking of ADR 0012).
   - An image-only PDF needs its pages drawn to an image first; whether that works with pdf.js on Obsidian mobile is unverified, and the fallback is the user's own screenshot or photo.

**Getting a scan into the vault (documented in the user guide, not built):**

- **iPhone:** the Files app ("Scan Documents", with the vault's folder as the place to save) or Notes ("Scan Documents", then save to Files). Both scan automatically.
- **Android:** Google Drive's scan, saved into the vault folder. That works only if the vault is in device storage; a vault in app storage is closed to other apps, and the user picks the file in the plugin's picker instead.
- **Obsidian 1.16 mobile** (early access for Catalyst users today; public later): the attachment menu scans pages as a PDF or as images into the vault. Whether the plugin can start it, or only point the user to it, is not verified and is not relied on.
- The plugin's picker works on every Obsidian version the plugin supports (minimum 1.11.4). Whether a file picker opened from a modal works in the new separate document of Obsidian 1.16 (`el.doc`, `el.win`) is to be tested on both systems.

**Not done:** manual entry of a receipt, a scanner or camera of our own, on-device OCR in the bundle, logins to retailer accounts, private app APIs, a built-in dependency on a third-party downloader (the Kassensturz route for Lidl would need its own addendum), any server of ours.

**Later options:** an import of the Art. 15 and Art. 20 exports (REWE Bonus HTML): the rows are day-level observations, never receipts, so they would live apart from receipt notes and feed only the history and price view, marked as such; the exact format needs a real export. A TSE data block read as **text** may serve the dedup key; reading the QR image waits for a reason to add a decoder.

### Review screen and sum check

Mandatory for both routes; **nothing is written before the user confirms**, including the original, which stays in memory until then.

- A table of the lines (editable cells for name, quantity, unit price, total, item, kind; this is where the user corrects what was read, and the only place where a line is typed), the chain, the date and the total, and one line "Sum of lines: X, printed total: Y".
- If the lines do not add up to the total (after discounts and deposit), the difference is shown in red and the save button says "Save with difference". The note records the difference in `check`. A receipt that adds up records `ok`.
- A duplicate (the same `dedup` hash as an existing note) is named before saving; the user may still save.
- The `Kind` and `Pack` cells (see above), a checkbox "Add regular prices to my price book" (preset on only where the chain has an eligible stop, else off with the reason; see Store) and the box "Keep the original" (preset from the setting).

### Price book feed

**Ownership.** The source word `receipt` is already free for the user: the Stores page offers "Kassenbon" (`src/ui/storesFields.tsx`), `src/storesCells.ts` reads `beleg` and `kassenbon`, and the test fixture has hand rows with it. A row is therefore **not** the plugin's because its source is `receipt`. The plugin's own rows carry a link to their receipt note after the word in the Source cell (`receipt [[2026-12-04 REWE a1b2c3]]`).

**This is checked against the code now, and it does not work today.** `parseSource` (`src/storesCells.ts`) does not know `receipt [[x]]` and returns free text, `rowOf` (`src/storesNote.ts`) drops that value, so the row has no source in the planner; and when the user edits the row on the Stores & prices page, `formatSource` writes the text through `cellText` and `defuse` (`src/lineEscape.ts`), which puts a zero-width space into `[[` and so breaks the link and, with it, the ownership. The decision is therefore: **the Source reader and writer get a structured form** `source` plus an optional `note` (the link target), read from `receipt [[...]]` in either language, kept by `formatSource` and by every edit of the Stores page (the link is written through a path of its own, never through `defuse`; the target is taken from a resolved link, and only a target that exists is written). This is its own small PR before the feed (PR 7a below), with a test that fails first (edit a row with a link, the link survives; today it does not).

A row is plugin-owned only if its link resolves to a note that carries the marker `better-cooking: receipt` (the marker, not the folder, so changing the folder setting or moving notes does not turn rows into hand rows). A hand-typed link to a real receipt note therefore makes that row owned, and the plugin may replace or remove it when that receipt is reviewed again; the docs say so. Every other row, including old hand rows with source `Kassenbon`, is a hand row and is never changed or replaced by a receipt. **Deleted or renamed note:** Obsidian updates the link on a rename (if its setting "Automatically update internal links" is on); if the note is deleted the link no longer resolves, the row stops being owned and becomes an ordinary hand row (aging like any hand price). **Accepted, no cleanup (a known limit):** a missing link target cannot be told from a note that has not synced yet, and a rename with "Automatically update internal links" switched off breaks the link the same way; deleting rows on that evidence could remove a price the user wants. The user deletes such a row by hand; the docs say so. A second receipt then adds its own row; a possible duplicate in the pool is harmless because the lowest price counts. Options considered: the link marker (chosen: visible, survives hand edits once the reader is fixed, shows where the price came from); a separate source word such as `receipt-note` (can still be typed by hand and is not traceable); not writing receipt prices into the price book and reading them from the notes at planning time (cleaner ownership, but the planner would read all notes on every plan and the pool of ADR 0012 would get a second source). **The last one is the fallback** and is taken if PR 7a cannot be done without breaking the Stores page.

**What is fed.** On confirmation, for each line that has an item key, the kind `regular` **confirmed by the user** (see Kind), no discount of its own, and a price per amount, the plugin writes or updates a price book row in the Stores note: Item = the key, Price from the unit price, Amount from `Pack` (or the per-kg price of a weight line, as a loose-goods amount), Seen = the receipt date, Source = `receipt [[note]]`. A line without `Pack` or a weight gives **no row**: a piece price cannot be used by the planner for a weight or volume amount (ADR 0012, weight against piece price gives no price). So only the lines the user completed with a pack size, and weight lines, enter the book.

**Store.** The Store cell is read by `refOf` (`src/chainKeys.ts`): a stop name from the Stops table gives its chain, and a chain name gives the chain only for **built** chains (`chainOf`). `refOf` does not know the name of a chain without a source (REWE, EDEKA, Netto, dm, Rossmann), which are the first targets of receipts, so a bare chain name there would be read as a legacy store. The decision that works in today's code uses the same predicates as the planner. A stop is **eligible** only if `isUsed` holds for it (`yes`, or `auto` with coordinates inside the radius; `src/chainUse.ts`), it has a **non-empty name**, and `keyerOf(storesText).refOf(name)?.id` gives the chain of the receipt (so the first stop of the table with the same name does not belong to another chain, `src/chainKeys.ts`). The plugin writes the name of the first eligible stop, in table order, into the Store cell; for a built chain the chain name would also do, but one rule is kept. With such a stop the chain is already a candidate of the planner (`used > 0`), so the new rows change nothing about which chains are candidates. With no eligible stop the box "Add regular prices to my price book" is **off** with the reason ("no stop of this chain is in use"), and **no row is written**; the user adds a stop and reviews again. No store or stop is created by the plugin. PR 7b has a test for each case that fails first: a stop with `auto` and no coordinates, a stop outside the radius, a stop with no name, and two stops with one name in different chains. The `- Chain:` lines of the old store sections are not used (#327). **No code change is needed for this**; resolving the chain name of an unbuilt chain in `refOf` would be a separate improvement, only if the owner wants rows without a stop. If the user renames or deletes that stop later, its rows are no longer resolved: `src/chainPlanInput.ts` turns an unresolved Store cell into a hand store, which is a candidate of its own in the plan, so a ghost store with the old receipt prices appears beside the chain until the row is edited or deleted. This is already so for hand rows and is accepted here; it may be tied to the Stops rename later.

**Relation to hand rows and fetched rows.** In ADR 0012 the supersede rule (the paragraph "One pool, one supersede rule", and `src/fetchedRows.ts`) applies between **fetched** rows and hand rows. Hand rows and receipt rows are not covered by a supersede rule: both are candidates in the same pool and the lowest price counts (principle 3). **Replacement key of a receipt row: chain, item key and the amount in the base unit, as hand rows are kept per need in ADR 0012 and `src/fetchedRows.ts`.** A row whose link points to the note being reviewed is always replaced by that note's new result (a corrected review of the same receipt updates its rows, and drops rows of lines that no longer qualify), whatever the date. Otherwise a receipt row is replaced only by a receipt row with a **later** `Seen` date of the same key; an older receipt never replaces a newer row, and a row of another amount is not touched, so a receipt for 0.5 l milk does not push out the 1 l row of an earlier one. A fetched `regular` row of the same store and key supersedes receipt rows (and hand rows) exactly as ADR 0012 says: when it is newer, passes the matching rules, and the product choice is not `no` or `ai-no`, and the brand rule holds. This ADR adds no new rule there.

- **Offer lines are not fed to the price book.** A receipt does not know how long an offer ran, an offer without its end ages like a regular price in ADR 0012, and an old offer price would pull the plan below the real price. They stay in the note, marked `offer`, and show in the history. If the owner wants them as offer rows with From and Until on the purchase day, that is a later addendum.
- Discount lines that belong to no item are ignored for prices.

### History view

A page of the plugin (like the shopping plan page, reached from the Stores & prices page and from the receipts folder's command), read-only. It is computed on demand from the receipt notes; nothing is cached in a file, and an in-memory cache keyed by modification time avoids re-reading unchanged notes (like `recipeReader`). Totals by month and by chain come from frontmatter alone, through Obsidian's metadata cache; the category totals read the tables, through the same in-memory index (modification time) as the name matching, so a note is read once until it changes. The logic is pure in `src/receiptHistory.ts` with tests.

1. **First version:** spend per month, per chain, and per category, with the categories being the existing aisles (`aisleOf` on the item key, else on the printed name; unmatched lines count as "other"). Deposit is shown on its own and does not count toward a category. A year selector; EUR only.
2. **Later:** the price of one item over time (chain, date, unit price, regular or offer) from the lines; a list of the purchases of one item.

Because the frontmatter and the table are plain, a user who prefers Dataview or Bases can build any other view without the plugin.

### Privacy

- **Everything stays in the vault.** Receipt notes and kept originals are personal data like the shopping list, synced like any note; the developers never see them. A vault in a public repository or a shared folder exposes them; the docs say so, as for the cards note.
- **Never** in `data.json`, logs, tests or this repository. Only the folder and the keep-original preset are in `data.json`. No receipt text goes to the console. Fixtures are written by hand with invented products and no real chain's data beyond the layout.
- **Folder and honesty.** The receipts lie in `Privat/` (`Private/`), which is a naming convention to help the user exclude the folder from a sync, a share or a publication; **the plugin does not encrypt** (ADR 0015).
- **What the note stores:** items, prices, date, chain, payment kind. **What it does not store, ever:** payment card digits, the loyalty card number, TSE data (signature, serial number, transaction counter), cashier and till identity, the store's address and phone. The parser drops them; the AI prompt asks for lines only. These stay in the original if the user keeps it, and in the picture sent to the AI route, which the review says before the click.
- **Dedup** uses a hash of chain, date, time, total and line count (and, where the TSE data is present as text, of its transaction number and TSE identity); only the hash is stored, never the TSE data itself.
- **Network.** Route 1 makes no request. Route 2 sends the picture to the user's own AI provider only on the click on "Read with my AI" (also for a screenshot of a loyalty app's receipt); the README gets its own entry in "Network use, accounts and privacy" (sent: the receipt picture, including whatever the bon prints; the provider's terms apply) in the PR that ships it.
- Loyalty numbers may be kept in the cards note (ADR 0012); they are not copied into receipt notes.

### What the plugin writes (for docs/architecture.md once accepted)

- In the receipts folder (ADR 0015, in a folder per year): one note per receipt (frontmatter and the `Lines` table as above, the title line, and nothing else); a new note when the user confirms a review, a rewrite of the same note only from a review of that receipt. The free section and unknown frontmatter keys are kept.
- In the optional attachments folder (ADR 0015): the original file, only if the user chose to keep it, and only on Save (never before).
- In the Stores note: price book rows with the name of a stop of the chain in the Store cell and source `receipt [[note]]` (added, updated or, for a corrected review of the same receipt, removed, and only then; only rows whose link resolves to a receipt note, never hand rows), only when the user left the box on, which needs an eligible stop of the chain (see Store); without one no row is written. Once PR 7a is done, the Source cell keeps the link on every edit of the Stores page.
- In `data.json`: the folder setting and the keep-original preset. No other state.
- A module row in architecture.md for every new file (note format, parsers per layout, review, history, AI image request).

## Consequences

- Purchases are kept in the user's vault for years in a form that survives losing the paper, the app or the retailer's retention period (3 to 4 years for the apps named above).
- Receipts can add regular prices of the user's own shops, as ADR 0012 expected, and fetched prices still take over when newer. The gain is smaller than ADR 0012 hoped: bons rarely print a pack size, so only lines the user completed with a `Pack`, and weight lines, give a price book row, and only after the user confirmed them as regular.
- The PDF route needs no network and no account, and is checked against the total. Parsers depend on layouts that the chains change; each has fixtures and a visible "cannot read" fallback to the AI route (an image of the receipt).
- Chains without a digital bon (Aldi), with an image only (Lidl app), or with an unknown format (dm, Netto, Rossmann, Globus) depend on route 2 until samples exist. Route 2 costs the user's AI quota and is only as good as the model; the review and the sum check are the safeguard, and its text-only `src/ai.ts` needs image blocks.
- Writing one note per purchase gives thousands of small notes over years; this is accepted for sync safety and Dataview use. The history reads frontmatter through the metadata cache to stay fast.
- Receipts are stored as ADR 0015 lays out (parent folder, `Privat/`, year folders, optional attachments folder), so the ADR 0014 setting "Receipts folder" has a new default and no other. Nothing about a receipt is typed by hand any more.
- Amends ADR 0012 in these places: "The photos are sent to the AI and not stored by the plugin" (stage 2, ~line 104) and "Receipt and flyer photos are not stored by the plugin" (~line 133) no longer hold for receipts the user chose to keep (flyers unchanged); stage 2 of ADR 0012 is limited to "chains that cannot be fetched" (~line 152) and the consequences at ~138 and ~139 (regular prices from receipts), which these routes replace for receipts of **all** chains, not only those that cannot be fetched. No new runtime dependency in the first versions. If the law of Bundestag printed paper 21/8867 passes, a standardized format may appear from 2028; this ADR neither depends on it nor blocks it.
- Docs to update when accepted: ADR 0012 itself (an amendment note at ~104, ~133, ~138, ~139 and ~152, in the style of its other amendments) and its status line in `docs/adr/README.md` (stays "Accepted, amended", with this ADR named), `architecture.md`, README (network entry for route 2, the receipts folder and the sentence that `Privat/` does not encrypt), SECURITY.md (untrusted images and receipt text), the user guide, CHANGELOG.

### PR plan

Each with its own issue and branch, small, each passing `pnpm check`:

1. This ADR (docs only).
2. Receipt note format and reader/writer (`src/receiptNote.ts`, pure, tests, the folder setting).
3. Parser framework, the sum check and the REWE and Penny layout with fixtures.
4. Import flow for a picked PDF: file picker, review screen, writing the note, the optional original (held in memory until Save). No price book feed yet.
5. History view, first version (month, chain, aisle).
6. Kaufland parser, then EDEKA parser (two PRs, each with fixtures and a sample the owner checked).
7. Price book feed, on its own because it is the riskiest part. First, in its own PR (7a), the structured Source (`receipt [[note]]`) in reader, writer and the Stores page, with the failing test; then the feed (7b): the store mapping through the Stops table, the kind confirmation, `Pack` as a suggestion, the replacement key with `Pack`, tests that hand rows (including `Kassenbon` ones) are never changed.
8. The import entry points: the command and the button "Import a receipt" (file from the vault or the device), the user guide text on the phone scanners and Obsidian's scanner, and the check of the picker in the separate document of Obsidian 1.16.
9. Route 2: image content blocks in `src/ai.ts`, strips, the JSON answer, the review, the README entry; image-only PDF after a mobile test.
10. Item price over time in the history view.
11. Later, each decided on its own: CSV where a sample exists, the Art. 15 and Art. 20 exports, TSE text for dedup, a Lidl route.

### Open points for the owner

Decided and so no longer open: the input routes (file or scan, no manual entry, no built-in OCR), the folder and its year folders (ADR 0015).

Remaining:

- The file name pattern (`YYYY-MM-DD <Chain> <short id>.md`, proposed).
- Whether "keep the original" is off by default (proposed) and whether a receipt may be saved with a sum difference (proposed: yes, marked).
- Whether the price book box is on by default (proposed: yes, but only for lines the user confirmed as regular and gave a pack size) and whether offer lines should ever become offer rows.
- Whether the history stays in the plugin page (proposed) or only as notes for Dataview.
- Whether the vision AI route may send a screenshot or photo to the user's own provider on the click (as ADR 0012 stage 2 already says for photos), and what the review says before the click (proposed: that the picture contains everything printed on the receipt).
- A sample of a real REWE CSV, a dm and a Lidl receipt (kept out of the repository) before those parsers.
- Test of `loadPdfJs` on Obsidian mobile before the PDF route ships there.

### Choices by the Engineer (pending the owner's confirmation)

- The two import entry points (vault file first, then device file) and no attempt to start Obsidian's own scanner from the plugin.
- Original files in `Privat/Anhänge/` (`Private/Attachments/`) instead of Obsidian's attachment setting, because ADR 0015 names this folder; card photos keep the attachment setting (ADR 0015).
- Folder names follow the note language, as in ADR 0015.
- The sum check, the price book feed and the limits above stay as proposed on 04.12.2026.
