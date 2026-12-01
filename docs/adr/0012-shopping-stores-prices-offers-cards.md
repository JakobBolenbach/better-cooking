# 0012: Shopping: stores, prices, offers and loyalty cards

- Status: Accepted
- Date: 2026-12-01 (proposed 2026-11-30)
- Decided by: Jakob Bolenbach (the owner's decisions); choices by the Engineer are listed separately and stand until the owner says otherwise

## Context

The shopping list (`src/shopping.ts`) merges ingredients and can put items into `## <Store>` sections (setting "Stores"). Issue #12 asked for lists per store and a price comparison; on 30.11.2026 the owner asked for more (#238): offers from flyers like the app kaufDA, suggestions by preference, loyalty cards at the till like Stocard, tips for loyalty customers, and the list grouped by aisle (#233, done).

The owner's decisions of 01.12.2026 (issue #238):

1. **Private use.** The plugin stores nothing at the developers'. Data is fetched for the user on their own device and kept in their own vault as a comparison, to build a shopping plan.
2. **The shopping plan comes first.** For the items on the list, a cheap plan that works in practice. The better price counts, offer or regular: an Aldi flyer price of 1.50 EUR loses against a Lidl regular price of 1.40 EUR. The goal is getting prices, not showing flyers.
3. **A catalog page** for browsing flyers is for later and for the app (#16), low priority.
4. **Stores are the user's business.** Which stores are near or where they usually shop, or a place with postcode (Berlin, Hamburg), never an exact location. No chain is preferred by the developer.
5. **Planner:** with only some stores chosen, a breakdown of what to buy where; or a plan with as few stores as possible, because every store costs travel, time at the till and fuel. Default at most 3 stores; everything adjustable.
6. **Loyalty cards** live in a synced note, not in per-device secret storage, and can carry a photo (some places, such as DHL stations, take only the barcode or the typed number, not a QR code).
7. **One note "Stores"** for stores, prices and tips.
8. **QR code:** use the dependency `qrcode-generator` (MIT, ~20 KB) if that is the usual way, else an own generator. Decide in the ADR with a reason.
9. **Legal:** build as in "Where prices can come from" below.

Research on 30.11.2026 (sources in issue #238):

- **Where prices can come from.** kaufDA (Bonial) and marktguru have no public API open to us; marktguru's terms forbid automated reading. Open-source clients for them, for REWE (client certificates from the app) and for Lidl Plus (app login) use private access. The legal position is the Engineer's assessment, accepted by the owner as the way to build; it is not legal advice:
  - Prices, product names and validity are facts and free.
  - The **collections** of the portals (kaufDA, marktguru, onlineprospekt.com, Flipp and others) are protected by database right (§87b UrhG); the private-copy exception (§87c (1) no. 1) does not cover electronic databases. Their terms of use forbid scraping, and app APIs are likely protected by technical measures (§95a UrhG).
  - The portals have contracts with the retailers; we do not. The risk would be the owner's as publisher of a public plugin, even if each user acts privately.
  - Product photos and flyer images are protected (§72 UrhG).
  - A single request started by the user to the **retailer's own public offer page**, facts only, is a **grey area kept narrow**, the same position as ADR 0005 for social media pages. Penny publishes schema.org data with a "Nur mit App" (app only) mark; Aldi Nord embeds its offers in the page. Aldi Süd, Kaufland, Netto and REWE answered 403 to a plain request.
- **Regular prices are in no flyer.** A plan that compares regular with offer prices needs them from elsewhere: a photo of a receipt read by the user's own AI, manual entry, and offers from retailer pages. Open Prices (Open Food Facts) is an open source of prices by product barcode; its coverage of German supermarkets is unknown. Its data is ODbL: the obligations (attribution, share-alike) apply when a database is redistributed, which we do not do; the attribution is shown wherever its data is displayed.
- **Loyalty cards.** A static barcode works at the till for PAYBACK (EDEKA, Netto, dm and others) and for existing Kaufland cards. Lidl Plus shows a static QR code. REWE Bonus, PENNY, the Netto app and Rossmann are app only or use changing codes; there the honest entry is "open the app". The barcode type of each card is not documented reliably, so the user picks it.
- **Algorithm.** With at most 8 candidate stores all store sets can be enumerated exactly in milliseconds (about 14k steps for 60 items with at most 3 stores).

## Decision

Stages. Stage 1 works fully offline. Prices arrive in stage 2 and 3, always on the user's click and always into the user's own vault.

### Principles

1. **Not done:**
   - private APIs of aggregators or of retailer apps (REWE, Lidl Plus, EDEKA);
   - fetching from aggregator portals at all, also with a click;
   - logging into loyalty accounts to read coupons;
   - any server of ours that collects, stores or relays prices, stores or cards;
   - flyer images or product photos from the web.
2. **Data stays with the user.** A request leaves the device only when the user starts it. Every new address is listed in the README ("Network use, accounts and privacy") before it ships.
3. **Facts only, one price pool.** Offer and regular price are compared as one pool: the lowest usable price wins.
4. **A portal as a source** is the owner's decision as publisher and would come as an addendum to this ADR.
5. **All input is untrusted data:** AI output (receipt, flyer) and parsed retailer pages are defused like imports (`defuse` in `src/recipeNote.ts`, line starts escaped with `LINE_START` from `src/lineEscape.ts`), pipes in table cells are escaped, and the tests use hostile fixtures.

### Stage 1: offline

**Note "Stores"** (default `Läden.md` / `Stores.md`; the file is found with the existing list-note resolution, `resolveListNote` and `findFile`, no second logic; labels are read in both languages whatever the note language, and written in the note language):

- one `## <Store>` section per store with two optional lines: `- Place: <town, postcode>` (a label only, never sent anywhere in stage 1) and `- Distance: <km>` (one way);
- **one price book table** for all stores:

  `| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |`

  - Item is the generic name as `ingredientKey` reads it ("Tomatensauce"), not the product name.
  - Price is for the amount in Amount (a pack: "500 g"; "per kg", "/kg", "per l", "/l" or in German "je kg", "je l" mark loose goods; both languages are read).
  - From and Until bound an offer; they are empty for a regular price. An offer counts only from..until. Dates are read as YYYY-MM-DD and also as dd.mm.yyyy.
  - Seen is the date the price was seen. Source is `manual`, `receipt`, `flyer` or `retailer page`; the suffix `(app)` marks an app-only price ("flyer (app)").
  - A regular price never expires. The plan shows its age, and a price older than the age after which a regular price is marked old (setting, default 90 days) is flagged "old price", not dropped.
  - Pack price to price for the needed amount: `src/shopAmount.ts`. Loose goods (Amount marked per kg or per l) are computed proportionally; any other amount is a whole pack. If there is no usable price for the unit (spoon, pinch, unit mismatch), the store has "no price" for that item.

- `- Tip: …` lines, written by hand only.

What the plugin writes in this note: the title line of a new note, the store sections and their two lines when the user edits a store in the view (a store it adds gets a `## <Store>` heading; a rename changes the heading and the store cell of that store's rows), the heading `## Prices` / `## Preise` with the table when there is none, and price book rows (added, changed, removed, also with the store when the store is removed) when the user saves them; stage 3 adds offer rows (below), and removes them as described there. It does not change other lines. The existing "Stores" setting (assignment words per store in `data.json`, used by `readStores` and `addToList` to sort items into `## <Store>` sections) stays where it is; the note adds place, distance, price book and tips and does not replace it. If a later stage moves the words, they get an own `Words:` line and the setting is used until they are migrated. architecture.md lists the lines the plugin owns.

_Amended 01.12.2026 while implementing #258 (Engineer decision): a `##` section is a store only if it has a Place, Distance or Tip line, or its name is in the price book's Store column, or it is empty (the heading alone, as the plugin creates it); sections of prose are not stores. If the price table lacks a column a saved row needs (From, Until, Seen, Source, Brand, Amount), the plugin appends that column (header, separator, an empty cell in every row) when it writes the row; nothing else in the existing rows changes. The note is written in the language it already has (headers, labels, title), the device's only for a new note._

_Amended 01.12.2026 (proposed, Engineer; Refs #238; owner question 10 of the price design is still open): the owner wants nothing typed that the plugin can fetch (a design for fetched prices is proposed separately). Stage 1 is therefore trimmed in the UI without losing data. The store form has no distance field; a `- Distance:` line written in the note is still read, kept and used. The cost per km is not offered in the settings; the stored value (default 0.30 EUR) is still read, and the settings show it under "More" only while it differs from the default, so a value set in 1.2.0-beta.4 can still be seen and changed. Travel still counts only when every candidate store has a distance, so for most users it is ignored; the plan's note about missing distances appears only in the mixed case (some stores have a distance, others not) and names the stores without one and the line to write. The cost per extra store moves under "More" in its settings group. The manual price form is behind a secondary button "Price by hand". The empty-state texts no longer tell the user to type prices. Where this amendment differs from the text below, the amendment wins: stores are entered as names and optionally a place; distance is a hand-written line only._

**Stores** are entered by the user. The planner's candidate stores are the store sections of the Stores note plus the stores named in the price book, matched with the existing name folding; a store without a section has no distance, and since travel is all or nothing it is then ignored for all stores, and the view names that store. Stores are entered as follows: names, optionally place and distance. No store list is built in, and no chain has a priority. Aisle order per store is optional and later.

**Planner** (`src/shopPlan.ts`, pure), two modes:

- **Chosen stores:** the user picks the stores; the result says what to buy where (each item at its cheapest chosen store). A store with nothing to buy shows "nothing to buy here" and costs nothing.
- **Cheapest with at most N stores:** every set of up to N stores is tried and the plans are ranked by total cost; the view shows what an extra store saves.

Items no store of the plan sells are listed as missing, with the cheapest store and price elsewhere if one sells them; they add nothing to the total. In the mode "at most", plans rank by the number of missing items first (fewer always wins), then by total cost (prices, per-store cost, travel) plus the missing items' cheapest known prices (2 EUR if unknown) to break ties in the missing count, then fewer stores. So a plan is not better just because it skips items. With at least two stores visited, a store used for only one or two items whose per-store and trip cost exceed what those items cost there comes with a "detour" hint ("Store X only for bread: the trip costs 12 EUR"); the user can drop it with the mode "chosen". The result also says what one more store saves, or how many missing items it would cover.

_Amended 01.12.2026 while implementing #241: fewer missing items rank first, then total; detours are shown as hints._

_Amended 01.12.2026 while implementing the planner page (#261; Engineer decisions, to be confirmed by the owner):_

- _Amount forms in the price book: "per piece", "je Stück", "/Stück" and "pro Stk." mean one piece costs the price; "1 Stück" and "6 pcs" are packs of pieces; Stück, Stk, pcs and piece are no unit. Pieces are never estimated against weight: with prices only by weight and a list in pieces (or the reverse) the item has no price and the page says so, with the reason._
- _A container with a size in the name ("2 Dosen Tomaten (400 g)") is its content (800 g) and takes only pack prices, never loose goods ("per kg"); a container without a size counts as pieces._
- _A price for a general item ("Mehl") is a labelled fallback for a more specific list item ("Weizenmehl") by the `atHome` rule of `src/cookFromHome.ts` (when in doubt, different: "Dinkelmehl" is not "Mehl"): only a pack price, and only for a store that has no usable price of its own for that item._
- _Rows of one ingredient on the list are bundled: amounts of one kind (weight, volume, pieces) add up; a row without amount, and amounts that cannot be priced (spoons), are dropped when a row with a priceable amount exists; different kinds stay separate items._
- _The brand setting is not offered until list items carry a brand; the planner keeps its brand option._

Settings, all adjustable: maximum number of stores (default 3), cost per extra store (default 2 EUR), cost per km (default 0.30 EUR), brand "any" or "same", with or without app-only prices, age after which a regular price is marked old (default 90 days). **Travel counts only when every candidate store has a distance**: the entered one-way km is doubled (there and back) and multiplied by the cost per km, store by store. Otherwise travel is ignored for all stores and the plan says "no distances: ranked by prices and per-store cost". No coordinates, no home position, no routes: the owner wants no exact location.

**Loyalty cards in a synced note** (setting "Cards note", default `Kundenkarten.md` / `Loyalty cards.md`; an existing note of that name is adopted only if it has a card (`Number:`, `Type:` or image line); the plugin pins the note in the setting with every write while no path is set; _Engineer decision 01.12.2026, #259_), one `## <Card>` section per card with `- Number: …`, `- Type: EAN-13 | EAN-8 | Code 128 | app` and optionally a photo embedded as an image; a card may be photo only. The cards note is found like the Stores note (`resolveListNote`, `findFile`). The plugin writes a card entry from the card dialog; only when the user picks a photo there does it save it in the vault's attachment folder (the Obsidian setting) and link it. The view shows a card full screen on white as barcode (own generator, `src/barcode.ts`), the typed number in clear text, or the photo; for app-only programs "open the … app". This covers PAYBACK, Kaufland and places like DHL stations that take only the barcode or the number. The plugin never reads, creates or shows PIN or password fields; tests use invented numbers.

- **Why this does not break the hard limit "secrets only in Obsidian's secret storage".** A card number is an identifier shown to the cashier at every till and printed on the card, not a password. Misuse is limited (someone could collect points on it), and it is the owner's explicit decision to sync it, because per-device storage would be annoying. AGENTS.md gets one clarifying sentence in the same PR as this ADR. Keys, tokens and passwords stay in secret storage.
- **Warning in the docs (user guide, settings):** the card note and photos are synced like every note. A vault in a public git repository or a shared folder exposes the numbers.

### Stage 2: prices from the user's own AI

- **Receipt photo, flyer photo or pasted flyer text** go to the user's own AI (the existing setting); the plugin fetches nothing. The README gets its own entry in "Network use, accounts and privacy" for this, like "Translate with your own AI". The AI normalises the lines to generic item names; the user corrects them in a review before anything is saved. The result goes into the price book with its source. The photos are sent to the AI and not stored by the plugin.
- A flyer photo is also the way for chains that block plain requests (Aldi Süd, Kaufland, Netto, REWE).

### Stage 3: offers from the retailers' own pages, on click

- A button "Load offers" per chain makes one request to the chain's own public offer page, **only for items on the shopping list**. Penny first (machine readable), then Aldi Nord. Each chain is parsed behind an `OfferSource` interface (pure parser with fixtures, thin fetch layer), keeping name, price, unit price, validity and the app-only mark, with no images. A chain that refuses is shown as "not available", never worked around.
- The plugin writes these rows with source `retailer page`. At the next "Load offers" for that source it removes the plugin-written retailer rows (source `retailer page`, with or without the `(app)` suffix) whose Until has passed, all of them deliberately, and only those; architecture.md lists this write when it is implemented.
- **Checklist for every parser PR:** read the retailer's terms of use and robots rules first and note the result in the PR. When stage 3 ships, README ("Network use, accounts and privacy") and SECURITY.md name the addresses and the grey area. If a request sends the postcode or a market id of a store to that retailer, the README says so.
- **Open Prices (Open Food Facts): to evaluate** as a source for regular prices by barcode, decided in an addendum after a trial.

### Later

- Catalog page for browsing flyers (the app, #16, or later in the plugin).
- Nearby stores via OpenStreetMap, only if the owner wants it.
- Aisle order per store.

## Engineer choices, to be confirmed by the owner

These stand until the owner says otherwise.

- "As few stores as possible" is read as: the cheapest plan with at most N stores (default 3); the cost per store makes fewer stores win.
- Travel counts only when every candidate store has a distance; otherwise it is ignored for all.
- Fewer missing items rank first, then total cost (ties in the missing count are broken by total plus the missing items' cheapest known prices), then fewer stores; missing items are only listed (with the cheapest store and price elsewhere); a store used for one or two items that cost less than its per-store and trip cost is shown as a detour hint (amended 01.12.2026).
- The cards live in a separate note, not in "Stores".
- The first store is free of the per-store cost; defaults 2 EUR per extra store and 0.30 EUR per km.
- A regular price is marked old after 90 days. An offer with a start but no end ages like a regular price (from Seen, else from its start); an offer with an end never ages.
- The price book columns above.
- Tips are written by hand only. The owner wanted tips for loyalty customers; they are welcome as hand-written lines and may come from the AI review later.
- Stage 3 takes only items on the shopping list.
- Receipt and flyer photos are not stored by the plugin.
- **QR code is deferred.** Stage 1 shows barcode, typed number and photo. Once a card is known whose QR content the user can enter as text, `qrcode-generator` (MIT, about 20 KB) is added as the owner decided on 01.12.2026, with its license file in `licenses/`, its banner through `esbuild.config.mjs` and an entry in THIRD_PARTY_NOTICES.md, each with a reason in the PR (bundle size matters on mobile). An own encoder would be a few hundred lines of Reed-Solomon and mask logic.

## Consequences

- Stage 1 needs no network and no account. A plan is only as good as the price book; useful plans need prices entered by hand or read from receipts (stage 2).
- Coverage like kaufDA is not reached on purpose. Regular prices come from receipts, so the price book fits the user's own shops and improves with use.
- Receipt and flyer photos go to the user's own AI only on their click, like other imports (ADR 0005).
- The pure parts (planner, barcodes, pack amounts, offer parsers) port to the app (#16). A web app cannot fetch retailer pages from the browser (CORS).
- Card numbers sync to every device, and so does the risk of a public repository; the docs say so.
- No new runtime dependency in stage 1.
- Prices, stores and card numbers are personal data in the vault, like the shopping list; the developers never see them.
