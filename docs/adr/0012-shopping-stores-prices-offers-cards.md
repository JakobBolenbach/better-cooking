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
4. **Stores are the user's business.** Which stores are near or where they usually shop, or a place with postcode (Berlin, Hamburg), never an exact location. _(superseded 02.12.2026, see below)_ No chain is preferred by the developer.
5. **Planner:** with only some stores chosen, a breakdown of what to buy where; or a plan with as few stores as possible, because every store costs travel, time at the till and fuel. Default at most 3 stores; everything adjustable.
6. **Loyalty cards** live in a synced note, not in per-device secret storage, and can carry a photo (some places, such as DHL stations, take only the barcode or the typed number, not a QR code).
7. **One note "Stores"** for stores, prices and tips. _(Narrowed, see "Amended 01.12.2026: fetched prices", Storage.)_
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

Stages. Stage 1 works fully offline. Prices arrive in stage 2 and 3, always on the user's click and always into the user's own vault. _(Superseded in part: the amendment "Amended 01.12.2026: fetched prices" lets a fetch also start when the user opens the plan, under the rules there.)_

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

- one `## <Store>` section per store with two optional lines: `- Place: <town, postcode>` (a label only, never sent anywhere in stage 1) _(superseded 02.12.2026, see below)_ and `- Distance: <km>` (one way);
- **one price book table** for all stores:

  `| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |`

  - Item is the generic name as `ingredientKey` reads it ("Tomatensauce"), not the product name.
  - Price is for the amount in Amount (a pack: "500 g"; "per kg", "/kg", "per l", "/l" or in German "je kg", "je l" mark loose goods; both languages are read).
  - From and Until bound an offer; they are empty for a regular price. An offer counts only from..until. Dates are read as YYYY-MM-DD and also as dd.mm.yyyy.
  - Seen is the date the price was seen. Source is `manual`, `receipt`, `flyer` or `retailer page`; the suffix `(app)` marks an app-only price ("flyer (app)").
  - A regular price never expires. The plan shows its age, and a price older than the age after which a regular price is marked old (setting, default 90 days) is flagged "old price", not dropped.
  - Pack price to price for the needed amount: `src/shopAmount.ts`. Loose goods (Amount marked per kg or per l) are computed proportionally; any other amount is a whole pack. If there is no usable price for the unit (spoon, pinch, unit mismatch), the store has "no price" for that item. _(superseded 02.12.2026, see below)_

- `- Tip: …` lines, written by hand only.

What the plugin writes in this note: the title line of a new note, the store sections and their lines when the user edits a store in the view (the `Distance` line is no longer written by the view, see the amendment, "Stage 1 changes"; a store it adds gets a `## <Store>` heading; a rename changes the heading and the store cell of that store's rows; for fetched prices see the amendment, "Plugin writes added"), the heading `## Prices` / `## Preise` with the table when there is none, and price book rows (added, changed, removed, also with the store when the store is removed) when the user saves them; stage 3 adds offer rows (below), and removes them as described there. It does not change other lines. The existing "Stores" setting (assignment words per store in `data.json`, used by `readStores` and `addToList` to sort items into `## <Store>` sections) stays where it is; the note adds place, distance, price book and tips and does not replace it. If a later stage moves the words, they get an own `Words:` line and the setting is used until they are migrated. architecture.md lists the lines the plugin owns.

_Amended 01.12.2026 while implementing #238 (product matching, Engineer addition): the Stores note also holds the section `## Product choices` / `## Produktwahl` with a table `| Item | Store | Product | Choice |` (Choice `yes`, `no`, `ai-yes`, `ai-no`). The plugin writes only the rows of that table (and the section with its table, at the end of the note, when there is none), rewrites the store cell of those rows when a store is renamed, removes the rows of a removed store, and leaves a table of another shape in that section alone. The heading cannot be a store name. This sentence does not replace the fuller amendment for fetched prices (separate branch); it only covers the table._

_Amended 01.12.2026 while implementing #258 (Engineer decision): a `##` section is a store only if it has a Place, Distance or Tip line, or its name is in the price book's Store column, or it is empty (the heading alone, as the plugin creates it); sections of prose are not stores. If the price table lacks a column a saved row needs (From, Until, Seen, Source, Brand, Amount), the plugin appends that column (header, separator, an empty cell in every row) when it writes the row; nothing else in the existing rows changes. The note is written in the language it already has (headers, labels, title), the device's only for a new note._

**Stores** are entered by the user. The planner's candidate stores are the store sections of the Stores note plus the stores named in the price book, matched with the existing name folding; a store without a section has no distance, and since travel is all or nothing it is then ignored for all stores, and the view names that store. _(superseded 02.12.2026, see below)_ Stores are entered as follows: names, optionally place and distance. No store list is built in, and no chain has a priority. _(Changed: the view no longer asks for a distance, see the amendment, "Stage 1 changes"; stores also come from "Find stores", see "Markets" there.)_ Aisle order per store is optional and later.

**Planner** (`src/shopPlan.ts`, pure), two modes:

- **Chosen stores:** the user picks the stores; the result says what to buy where (each item at its cheapest chosen store). A store with nothing to buy shows "nothing to buy here" and costs nothing.
- **Cheapest with at most N stores:** every set of up to N stores is tried and the plans are ranked by total cost; the view shows what an extra store saves.

Items no store of the plan sells are listed as missing, with the cheapest store and price elsewhere if one sells them; they add nothing to the total. In the mode "at most", plans rank by the number of missing items first (fewer always wins), then by total cost (prices, per-store cost and, where it counts, travel) plus the missing items' cheapest known prices (2 EUR if unknown) to break ties in the missing count, then fewer stores. So a plan is not better just because it skips items. With at least two stores visited, a store used for only one or two items whose per-store cost exceeds what those items cost there comes with a "detour" hint ("Store X only for bread: the extra store costs 2 EUR, the bread 1.20 EUR"); the user can drop it with the mode "chosen". The result also says what one more store saves, or how many missing items it would cover.

_Amended 01.12.2026 while implementing #241: fewer missing items rank first, then total; detours are shown as hints._

_Amended 01.12.2026 while implementing the planner page (#261; Engineer decisions, to be confirmed by the owner):_

- _Amount forms in the price book: "per piece", "je Stück", "/Stück" and "pro Stk." mean one piece costs the price; "1 Stück" and "6 pcs" are packs of pieces; Stück, Stk, pcs and piece are no unit. Pieces were first never estimated against weight; this is reversed by the fetched-prices amendment ("Amounts and prices": a need in pieces against prices by weight is priced through typical piece weights and marked as estimated, `src/pieceWeights.ts`, with #274); a need in weight against prices per piece still has no price and the page says so, with the reason._
- _A container with a size in the name ("2 Dosen Tomaten (400 g)") is its content (800 g) and takes only pack prices, never loose goods ("per kg"); a container without a size counts as pieces._
- _A price for a general item ("Mehl") is a labelled fallback for a more specific list item ("Weizenmehl") by the `atHome` rule of `src/cookFromHome.ts` (when in doubt, different: "Dinkelmehl" is not "Mehl"): only a pack price, and only for a store that has no usable price of its own for that item._
- _Rows of one ingredient on the list are bundled: amounts of one kind (weight, volume, pieces) add up; a row without amount, and amounts that cannot be priced (spoons), are dropped when a row with a priceable amount exists; *(spoons: superseded 02.12.2026, see below)* different kinds stay separate items, except pieces of an ingredient with a typical piece weight, which join its weight item (marked estimated; a store with only a price per piece gets the need back in pieces) unless that item comes from a container._
- _The brand setting is not offered until list items carry a brand; the planner keeps its brand option._

Settings, all adjustable: maximum number of stores (default 3), cost per extra store (default 2 EUR), cost per km (default 0.30 EUR; _no longer in the main settings, see the amendment, "Stage 1 changes"_), brand "any" or "same", with or without app-only prices, age after which a regular price is marked old (default 90 days). **Travel counts only when every candidate store has a distance**: the entered one-way km is doubled (there and back) and multiplied by the cost per km, store by store. Otherwise travel is ignored for all stores _(superseded 02.12.2026, see below)_ (_the plan's note about it now appears only in the mixed case, see "Stage 1 changes"_). No coordinates, no home position, no routes: the owner wants no exact location. _(superseded 02.12.2026, see below)_

**Loyalty cards in a synced note** (setting "Cards note", default `Kundenkarten.md` / `Loyalty cards.md`; an existing note of that name is adopted only if it has a card (`Number:`, `Type:` or image line); the plugin pins the note in the setting with every write while no path is set; _Engineer decision 01.12.2026, #259_), one `## <Card>` section per card with `- Number: …`, `- Type: EAN-13 | EAN-8 | Code 128 | app` and optionally a photo embedded as an image; a card may be photo only. The cards note is found like the Stores note (`resolveListNote`, `findFile`). The plugin writes a card entry from the card dialog; only when the user picks a photo there does it save it in the vault's attachment folder (the Obsidian setting) and link it. The view shows a card full screen on white as barcode (own generator, `src/barcode.ts`), the typed number in clear text, or the photo; for app-only programs "open the … app". This covers PAYBACK, Kaufland and places like DHL stations that take only the barcode or the number. The plugin never reads, creates or shows PIN or password fields; tests use invented numbers.

- **Why this does not break the hard limit "secrets only in Obsidian's secret storage".** A card number is an identifier shown to the cashier at every till and printed on the card, not a password. Misuse is limited (someone could collect points on it), and it is the owner's explicit decision to sync it, because per-device storage would be annoying. AGENTS.md gets one clarifying sentence in the same PR as this ADR. Keys, tokens and passwords stay in secret storage.
- **Warning in the docs (user guide, settings):** the card note and photos are synced like every note. A vault in a public git repository or a shared folder exposes the numbers.

### Stage 2: prices from the user's own AI

- **Receipt photo, flyer photo or pasted flyer text** go to the user's own AI (the existing setting); the plugin fetches nothing. The README gets its own entry in "Network use, accounts and privacy" for this, like "Translate with your own AI". The AI normalises the lines to generic item names; the user corrects them in a review before anything is saved. The result goes into the price book with its source. The photos are sent to the AI and not stored by the plugin.
- A flyer photo is also the way for chains that block plain requests (Aldi Süd, Netto, REWE). _(Aldi Süd is now fetched: superseded 02.12.2026, see below)_ _(Kaufland is now fetched, see the amendment, "Sources"; a flyer photo stays the way for chains that are not built.)_

### Stage 3: offers from the retailers' own pages, on click

- A button "Load offers" per chain makes one request to the chain's own public offer page, **only for items on the shopping list**. Penny first (machine readable), then Aldi Nord. _(Superseded: the amendment "Amended 01.12.2026: fetched prices" stores the whole weekly food offer list, fetches per store, and sets the order and the request limits.)_ Each chain is parsed behind an `OfferSource` interface (pure parser with fixtures, thin fetch layer), keeping name, price, unit price, validity and the app-only mark, with no images. A chain that refuses is shown as "not available", never worked around.
- _(Superseded by the amendment, "Storage": fetched rows go into notes per store, not into the price book.)_ The plugin writes these rows with source `retailer page`. At the next "Load offers" for that source it removes the plugin-written retailer rows (source `retailer page`, with or without the `(app)` suffix) whose Until has passed, all of them deliberately, and only those; architecture.md lists this write when it is implemented.
- **Checklist for every parser PR:** read the retailer's terms of use and robots rules first and note the result in the PR. When stage 3 ships, README ("Network use, accounts and privacy") and SECURITY.md name the addresses and the grey area. If a request sends the postcode or a market id of a store to that retailer, the README says so.
- **Open Prices (Open Food Facts): to evaluate** as a source for regular prices by barcode, decided in an addendum after a trial.

### Later

- Catalog page for browsing flyers (the app, #16, or later in the plugin).
- Nearby stores via OpenStreetMap, only if the owner wants it. _(superseded 02.12.2026, see below)_
- Aisle order per store.

## Engineer choices, to be confirmed by the owner

These stand until the owner says otherwise.

- "As few stores as possible" is read as: the cheapest plan with at most N stores (default 3); the cost per store makes fewer stores win.
- Travel counts only when every candidate store has a distance; otherwise it is ignored for all. _(superseded 02.12.2026, see below)_ _(Unchanged in the planner; the UI no longer asks for distances, see the amendment, "Stage 1 changes".)_
- Fewer missing items rank first, then total cost (ties in the missing count are broken by total plus the missing items' cheapest known prices), then fewer stores; missing items are only listed (with the cheapest store and price elsewhere); a store used for one or two items that cost less than its per-store and trip cost is shown as a detour hint (amended 01.12.2026; _the trip cost is part of the comparison only where travel counts, see the amendment, "Stage 1 changes"_).
- The cards live in a separate note, not in "Stores".
- The first store is free of the per-store cost; defaults 2 EUR per extra store and 0.30 EUR per km _(the km cost leaves the main settings, see the amendment, "Stage 1 changes")_.
- A regular price is marked old after 90 days. An offer with a start but no end ages like a regular price (from Seen, else from its start); an offer with an end never ages.
- The price book columns above.
- Tips are written by hand only. The owner wanted tips for loyalty customers; they are welcome as hand-written lines and may come from the AI review later.
- Stage 3 takes only items on the shopping list. _(Superseded for offers, see the amendment, "Sources" and the database-right decision under "Storage".)_
- Receipt and flyer photos are not stored by the plugin.
- **QR code is deferred.** Stage 1 shows barcode, typed number and photo. Once a card is known whose QR content the user can enter as text, `qrcode-generator` (MIT, about 20 KB) is added as the owner decided on 01.12.2026, with its license file in `licenses/`, its banner through `esbuild.config.mjs` and an entry in THIRD_PARTY_NOTICES.md, each with a reason in the PR (bundle size matters on mobile). An own encoder would be a few hundred lines of Reed-Solomon and mask logic.

## Consequences

- Stage 1 needs no network and no account. A plan is only as good as the price book; useful plans need prices entered by hand or read from receipts (stage 2). _(Superseded: the plan must work from fetched prices, see the amendment, "Correction".)_
- Coverage like kaufDA is not reached on purpose. Regular prices come from receipts, so the price book fits the user's own shops and improves with use. _(Superseded: regular prices are also fetched, see the amendment, "Sources" and "Amounts and prices".)_
- Receipt and flyer photos go to the user's own AI only on their click, like other imports (ADR 0005).
- The pure parts (planner, barcodes, pack amounts, offer parsers) port to the app (#16). A web app cannot fetch retailer pages from the browser (CORS).
- Card numbers sync to every device, and so does the risk of a public repository; the docs say so.
- No new runtime dependency in stage 1.
- Prices, stores and card numbers are personal data in the vault, like the shopping list; the developers never see them.

## Amended 01.12.2026: fetched prices

Owner wish of 01.12.2026 (#238), proposed by the Engineer. The points marked "Engineer decision 01.12.2026, to be confirmed by the owner" stand until the owner answers. The status stays Accepted; this is an amendment.

**Superseded by this amendment** (each place is also marked above): principle 7 and the stage 3 rule of writing retailer rows into the price book (Storage); "Load offers" per chain with one request, only list items and Penny first (Sources); "always on the user's click" (When); "pieces are never estimated" of #261 (Amounts and prices); the Distance field of the store form and the cost per km in the main settings (Stage 1 changes); Kaufland as a flyer-photo-only chain of stage 2 (Sources); the hand-entry-only regular prices of the Consequences. Where the old text and this section differ, this section binds.

**Correction.** The owner wants the plugin to **fetch** prices (weekly offers and regular prices) for the stores near the user, keep them in the user's vault and plan the cheapest purchase with at most 3 stores. The better price counts, offer or regular. Nothing should require typing prices. Stage 1 built a manual price book, distances and per-store costs instead. That was the wrong focus. It stays as a fallback ("Price by hand"), but the plan must work from fetched prices. This extends stage 3 and comes before stage 2; stage 2 (receipts and flyer photos with the user's own AI) stays for chains that cannot be fetched.

### Sources

Only the retailer's own public pages, with a plain request through Obsidian's `requestUrl`, its default User-Agent and no cookies. Every request is started by the user (see "When"). Each chain is a `ChainSource` (this replaces the name `OfferSource`): pure parsers with self-written fixtures, and a thin fetch layer with a host allowlist, at least one second between requests to the same host, a timeout, a size cap and a request limit.

**Numbers in this amendment.** Every number below (request and byte limits, row limits, score threshold, candidate counts, day counts, the 30% rule) is an **initial value**. The implementation may tune it after measuring and must document the values it ships in `docs/architecture.md` and in tests; changing a number needs no new ADR, changing what a rule means does.

**Request limits (initial values).**

- A run makes at most 100 requests per chain, of them at most 60 product pages. The byte budget is the sum of the response bodies as read; it is checked before each request, and when it is spent the run stops with what it has. Because a response cannot be aborted, the last one may push the total over the budget by up to the size cap, so the budgets are targets, not hard ceilings, and texts for the user say "about", never "at most". Starting values: **offers 6 MB per store; regular prices 12 MB per store and run on the button, 4 MB per store and day on the automatic fetch**. _(per store: superseded 02.12.2026, now per chain, see below)_ They follow the known sizes: offer pages 1-4 MB; an Aldi Nord product page 0.2-1.8 MB, so 60 pages can reach about 100 MB and the 12 MB budget ends a run after roughly 7 to 60 pages, depending on the pages (the 4 MB budget of the automatic fetch after roughly 2 to 20); the products sitemap of Aldi Nord counts against the budget when it is read (**verified on 02.12.2026: `/sitemaps/.aldi-nord-sitemap-products.xml`, about 430 kB with about 2400 product addresses**; if it ever grows over the 8 MB cap per response, Aldi Nord has no fetched regular prices until the lookup is changed, and this ADR is updated). The sitemap is needed only to find a product the first time: **the product page address (a path on the same host) is stored in the regular row** (column Page), so a refresh of a known item reads its page directly and no sitemap. **No item-to-product link is stored:** on the next run the caller derives the stored pages of an item (`WantedItem.pages`) from the stored regular rows whose product passes the match for the item; the caller derives them with `productMatch` on the item's name without the unit, and the chain checks them the same way. The first 3 stored pages of an item are tried. A stored page that is gone (404, 410) or answers 200 without any product record (a delisted product, a redirect) does not count: the search takes its place, so an item can cost up to 6 page requests (the 60 per run still apply). Such pages are reported by the chain (`gone`) and the caller drops their rows; they never make the run `changed` (only search pages that load but cannot be read do). A stored page whose product no longer passes the match is reported `gone` only when the run was complete and at least one other page of the run fit an item, so the parser demonstrably works; otherwise the row stays (the page data may have changed, not the product). Never a page that gave a row or fit some item. A page that answers 200 without a product record is dropped only when at least one page of the run was read (else the layout may have changed: the row stays and the item gets no miss), and an item whose pages were read but did not fit gets no miss while no page of the run fit any item (possible parser drift). One unreadable search page alone is not `changed`; two with none read are. The search runs when none of the stored pages gave a price. A page that fits an item but showed an offer price gives no row and is searched again next time. A run reads the sitemap at most once, and not at all when every due item has a stored page that still gives a price, or a remembered miss. A product that is not found is remembered as a miss for 30 days and not asked again.
- **The Penny market list** (about 4 MB, `/.rest/market`) is read when a Penny store is fetched with offers due and its region is not yet confirmed for the current week (by a fetch of that market and region this week, by a search, or by an earlier read of the list this week): at most once per Penny week and store _(per store: superseded 02.12.2026, now per chain, see below)_ also when the offers failed afterwards or the app was restarted in between (the confirmation, market with region and day, is kept per device in Obsidian's local storage and is not synchronised, so another device reads the list once itself), and once per run for all Penny stores. It has **its own byte budget of 6 MB per chain and run**, not counted against a store's offers budget. A market that is no longer in the list is shown as "market not found, please search again", recorded as the attempt of the store (`error`), and the list is not read again for it that day.
- **One request at a time for the whole plugin.** The queue and the pause of one second per host hold across "Find stores" and "Fetch prices": while one of them is on, the other does not start (its button is off), so two requests never go to the same host side by side. The pause per host and the request still running to a host (requestUrl cannot abort it, so also one that a cancel stopped waiting for) are one shared clock (`HostPace`), so the pause also holds across the hand-over from one run to the next.
- Timeout 30 s per request, size cap 8 MB per response. Obsidian's `requestUrl` can neither abort a request nor stream it, so these two are honest limits of what the plugin **accepts**, not of what is transferred: a response over 8 MB is discarded (not parsed, not stored), and a timeout or a cancel by the user ends the run, so no further request is sent (the one in flight may still finish in the background). The traffic is bounded by the budget and by the known page sizes (see above), not by the cap. A 60-70 MB PDF such as Lidl's cannot be loaded this way, which is one more reason it stays out. _(superseded 02.12.2026, see below)_
- What keeps this near the narrow grey area of the Context ("a single request ... facts only") is: only the pages a browser loads when the user opens the chain's offers (Aldi Nord: two pages, this week and the preview; Penny: the region page and its `/.rest/offers` JSON; Kaufland: the store's offer page; Globus: `pageitems.json` and, for "Find stores", the two store pages `/maerkte.php` and `/netformic/markets/list`), product pages only for items on the user's list, the Aldi Nord sitemap and the Globus `suggest` call, which a browser does not load on its own and which are part of the widening named below, the pause of one second per host, the budgets, and no crawl of whole ranges. That is **not** "one page per store": storing the whole weekly offer list and making several requests per run is a conscious widening of that position, decided by the Engineer as below and to be confirmed by the owner; the limits are its safeguard.

- **Order of work (Engineer decision):** Aldi Nord and Penny first, then Kaufland and Globus.
  - Aldi Nord: offers from `/angebote.html` and `/angebote-vorschau.html`; regular prices from product pages, found the first time through a products sitemap (address to be verified before the parser PR, see "Request limits"), only for items on the list; national, no market.
  - Penny: offers by selling region from the schema.org data of `/angebote/<week>/<region>`, app prices from the page's own `/.rest/offers` JSON; markets from `/.rest/market`.
  - Kaufland: offers from the embedded JSON of filiale.kaufland.de, filtered by the store's `.kloffers` list; stores from the sitemap and `.klstorebygeo`.
    - Kaufland has no postcode search (decision of the Developer for the Engineer to confirm): the sitemap lists stores by town only, the postcode is in each store's own file, and reading about 1000 files is not acceptable. "Find stores" for Kaufland therefore needs the town of the market (a postcode alone gives "enter the town", not "no store"); a search reads at most 41 files, about 41 s with the pause per host. A user in a village without a Kaufland has to type the nearest town. _(superseded 02.12.2026 where a place is set, see below)_ A store's offer counts only for the period the store's `.kloffers` list gives for the article. Missing regional offers (about 5 %) are a note on an `ok` outcome; `partial` stays for a limit or a cancel, and a `partial` outcome without rows replaces nothing.
  - Globus: offers from `pageitems.json` per store; regular prices from the product site's `suggest` per list item; the store list from two plain GET pages (`www.globus.de/maerkte.php` and `produkte.globus.de/netformic/markets/list`), filtered on the device.
- **Not built:** REWE and Rossmann (challenge pages), Netto Marken-Discount and Marktkauf (blocked main sites), dm (no offers; prices only through internal APIs), EDEKA (see below). They show as "not available"; their prices come by hand or from a receipt.

Engineer decisions 01.12.2026, to be confirmed by the owner:

- **Portals** (kaufDA, marktguru and similar): still no, also with a click. Principle 4 stands.
- **EDEKA:** left out. Its terms forbid automated reading, including storing extracted data.
- **Store-choice cookies** (Kaufland `x-aem-variant`, Norma): not now. Kaufland is read without the cookie (about 93-98% of a store's offers); Norma is not built.
- **Lidl:** food offers exist only as a large PDF on leaflets.schwarz, which lidl.de embeds. Later; the owner decides. _(superseded 02.12.2026, see below)_
- **Aldi Süd** flyer JSON (prospekt.aldi-sued.de): not now. _(superseded 02.12.2026, see below)_
- **Globus store list (amended 02.12.2026 in the Globus parser PR):** two plain GET pages, `www.globus.de/maerkte.php` (flyer code per store) and `produkte.globus.de/netformic/markets/list` (name, street, postcode, town), joined by the town path and filtered on the device; the postcode is not sent. The site's `POST /api/open` and with it the one named exception to "plain request" (`X-Requested-With`) are **dropped**: `get` has no POST and no extra header, and the call's answer also carries phone numbers and names of managers, which the plugin does not want. Every request stays a plain GET with Obsidian's default headers.
- **Globus regular prices are not always regular (Engineer decision, to be confirmed by the owner):** the `suggest` fragment shows no offer marker, and the flyer and the suggest list gave the same price for a milk. A product that is on the store's flyer today (same article number, or the same price with a shared word stem in the name) therefore gives **no `regular` row**; its page goes to `pages`, as for Aldi Nord. The flyer rows come from the offers run of the same store and day, else the flyer file is read once more (one request, about 1 MB). A false hit only costs a regular price; the hand price of the user is not superseded by an offer price. What this cannot catch: an offer that the flyer does not show but the shop list does.

### Markets

The user enters a postcode or town and ticks chains in "Find stores". Only then is the postcode (or the market id) sent, and only to the chains ticked. Markets are filtered by the same postcode, town or postcode prefix; no geocoding, no coordinates, no distances. The chosen market is written to the store's section as `- Chain:`, `- Market: <id> · <label>`, `- Region:` (where the chain needs it) and `- Prices: [[…]]`. _(superseded 02.12.2026, see below)_ A store without `Chain` is a store with prices by hand.

### Storage

Principle 7 is narrowed (Engineer): the note "Stores" keeps stores, hand prices, product choices and tips. Fetched prices go into **one plugin-owned note per store** _(per store: superseded 02.12.2026, now one per chain, see below)_ in the subfolder `Preise/` (`Prices/`) next to it (Engineer decision 01.12.2026, to be confirmed by the owner). It has front matter (chain, market, region, fetch time, week, source addresses, parser version, remembered misses), a section of offers (Product, Brand, Price, App price, Amount, Unit price, Deposit, From, Until, Id) and a section of regular prices (Product, Brand, Price, Amount, Unit price, Deposit, Seen, Kind, Id, Page; Page is the product page's path on the chain's host, empty for `earlier` rows; Kind is `regular` for a price the page shows as the normal price and `earlier` for a struck-through "statt" price of an offer).

- Offers are replaced as a whole on every successful fetch for that store (current week and preview rows together).
- Regular rows, `earlier` rows included, are updated by Id and dropped after 180 days without a refresh. They are not touched by the replacement of the offers, so earlier prices accumulate across weeks.
- The note says that changes in it are overwritten.
- **Invariants.** On every read the plugin checks: every Id is unique in the note; there is exactly one offers section and one regular section; the row counts in the front matter match the rows; every offer row's From..Until overlaps the offer week in the front matter (a preview week counts). A note that breaks one of them, or cannot be parsed, is **unreadable** and is treated as **missing**: the plan uses no row from it, says so for that store ("prices for X are damaged, fetch again"), its fetch state counts as absent (so nothing in it is fresh and a fetch is allowed, by the button and by the automatic fetch under its once-a-day rule, which is kept per device as well, see "When"), and the next fetch rewrites it. **What the rewrite keeps:** the offers are dropped (they are fetched anew, which is the point of the fetch); of the regular section, every row that is valid on its own (all cells valid, Kind `regular` or `earlier`) is kept, de-duplicated by Id with the newest Seen winning, so weeks of collected `earlier` rows and remembered pages survive a hand edit or a sync merge. If the regular section cannot be read at all, nothing is kept. The rows are not used for the plan until the rewrite. This also covers Obsidian Sync merging two devices' edits into one readable but mixed note (doubled Ids, two offer blocks, rows of two weeks).
- Several devices may fetch on their own and rewrite the same note; the last write wins. The last attempt per store (date and result, see "When") _(per store: superseded 02.12.2026, now per chain, see below)_ is in the note's front matter, so it syncs and a second device does not fetch again the same day once the note has arrived. The owner is asked whether only one device should fetch (open point).
- Facts only: no images, image addresses or descriptions. Food only, at most 1500 rows.

This replaces the stage 3 rule of writing retailer rows into the price book and removing the expired ones.

Engineer decision 01.12.2026, to be confirmed by the owner (database right): **the whole weekly food offer list of each chosen store is stored** (the offer pages listed under "Request limits"; the Aldi Nord sitemap and the Globus `suggest` call are part of this widening, not what a browser loads); **regular prices only for products the list needs**. No crawl of whole ranges.

### Matching

A list item is matched to products by its `ingredientKey` words (Engineer):

- German compounds count by their last part, so a more specific product fits a general item ("Mehl" takes "Weizenmehl"), never the reverse.
- A product whose word only begins with the item's word does not fit ("Zwiebelbrot", "Paprikapulver" for "Paprika").
- The product's aisle (`aisleOf`) must match the item's unless one of them is "other".
- **Modifier prefixes change the product** and are rejected unless the item itself carries the prefix: "Röst-", "Back-", "Panier-", "Gelier-", "Puder-", "Vanille-", "Kondens-", "Kartoffel-", "Johannisbrotkern-", the plant-drink words "Hafer-", "Soja-", "Mandel-", "Kokos-" and similar (the list lives in the code with its tests). A list item "Röstzwiebeln" or "Backpulver" can therefore match; "Zwiebeln" does not match "Röstzwiebeln". Rule 2 alone already covers "Paprikapulver"; "-pulver" is not a prefix and is not in the list.
- Kind words of the item must appear.
- **Rating.** A candidate's score is the number of words in its name that are neither the item's words, the brand, size or unit words, nor marketing filler ("Bio" is kept as a word). A candidate with a score above 2 (initial value) is rejected; of the rest the three with the lowest score (ties: the lower unit price) become price rows labelled with the product name. **Selection rule (one rule for the whole ADR):** the rating only decides which candidates are kept and in which order they are shown. Without a user or AI choice the planner takes the cheapest candidate that is usable for the need (principle 3). A choice changes that only as stated below.
- **Mandatory negative tests:** "Mehl" against "Paniermehl", "Kartoffelmehl", "Johannisbrotkernmehl"; "Zucker" against "Gelierzucker", "Puderzucker", "Vanillezucker"; "Milch" against "Kondensmilch", "Hafermilch"; "Zwiebeln" against "Röstzwiebeln"; "Paprika" against "Paprikapulver"; and the positive pairs "Backpulver" and "Röstzwiebeln" for items that carry the prefix.

Each plan line names its product, with "Not this product" and "Always this one". These choices are written to a table `## Product choices` / `## Produktwahl` (`| Item | Store | Product | Choice |`, Choice `yes`, `no`, `ai-yes`, `ai-no`) in the Stores note.

Engineer decision 01.12.2026, to be confirmed by the owner: the user's own AI can check the candidates, and its answer is applied directly without a review, marked "KI" (AI), but **only as a ranking**: `ai-yes` ranks a candidate first among the candidates of that item and store, `ai-no` ranks it last and marks it; **neither removes a candidate** or hides it, and neither overrides the user's own choices (`yes`, `no`), which always win. The plan takes the user's `yes` candidate if it is usable for the need, else an `ai-yes` candidate if usable, else the cheapest usable candidate; a `no` candidate is never taken, and an `ai-no` candidate only when no other is usable. Where a chosen candidate costs more than the cheapest, the line says so. **The trigger is the user's click only** ("Check matches with my AI"). It never runs as a consequence of a fetch, also not of the automatic fetch: item names and product names go to an AI provider only when the user asks for it, as with "Own AI" in the README and the hard limit "no network access the user did not start".

- **Product names are untrusted input to the prompt.** They come from retailer pages and may contain instructions. The prompt carries them only as **data inside a JSON structure** (item, and candidates with an index, the name capped at 80 characters, the size), never concatenated into instruction text; the system text says that the strings are data and not instructions. The answer must be JSON that is validated: only known candidate indexes, only `yes` or `no` per candidate, anything else is dropped. The same `defuse` and `LINE_START` handling as for imports applies where text is stored. Tests use hostile product names.

### Amounts and prices

- Retailer size texts are read into the Amount column's forms; the retailer's unit price checks the result.
- Engineer decision 01.12.2026, to be confirmed by the owner: **piece weights.** The #261 amendment "pieces are never estimated against weight" is reversed. For produce and similar goods sold by weight, a built-in table of typical piece weights (rounded up) chooses the packs or the loose price; the plan marks such a line "geschätzt" (estimated).
- Engineer decision 01.12.2026, to be confirmed by the owner: **struck-through "statt" prices** of an offer are stored as a **regular-price row of Kind `earlier`** (Seen = the fetch day, Id from the product and the kind) in the regular section, not in the offer row. So they accumulate and survive the weekly replacement of the offers. Under the legal rule the retailer must show the lowest price of the last 30 days, which can be an earlier offer, so it may lie below the true regular price. They are never a UVP, are a weaker source than a regular price, and are shown in the plan as "früherer Preis" (earlier price). An `earlier` row never supersedes a hand price or a `regular` row, and counts as a regular price only for a store and item that has no hand price and no `regular` row (it does not count for freshness, see "When"); offers compete as usual. Unknown prices are never estimated (no guess from another chain's private label). _(superseded in part 02.12.2026: reference prices, see below)_
- Engineer decision 01.12.2026, to be confirmed by the owner: **app prices** count by default (the existing setting stays). The deposit is shown, not compared.
- **One pool, one supersede rule** (Engineer): offers from any source count from..until. Price-book rows have only a generic item, not a product, so the rule is per **store and list item key** _(store means chain from 02.12.2026, see below)_ (`ingredientKey`): a regular price entered by hand or read from a receipt is superseded by a newer fetched `regular` row for the same store and the same item key. Only a row that passes the matching rules and is not marked `no` or `ai-no` in the product choices can supersede; a product the user rejected never takes a hand price away. "Newer" compares the hand row's Seen with the fetch day, and on the same day the hand price wins. **A hand row without a Seen is never superseded** (the user's own price stands; the column is optional). The tests cover a rejected product, a hand row without Seen and the same-day case. A hand price with a brand is superseded only by a fetched row of that brand, if the row has one. Otherwise both stay candidates and the plan names the product of each line. Per store, the plan says for how many items prices are known ("prices known for 12 of 30 items"). A store known only by its offers is not treated as not selling the other items, but the plan ranks by known prices.

### When

- **Per-store state** (in the store's note, front matter, so it syncs) _(per store: superseded 02.12.2026, now per chain, see below)_: the last fetch that worked (day and offer week), the last attempt (day and result: `ok`, `blocked`, `changed`, `offline`, `error`) and the row count that serves as the baseline of the 30% rule.
- **Offers are fresh per offer week and chain.** The _offer week_ of a chain is the validity window of its current offers, by default Monday to Sunday (a parser may state another window, such as the week of Penny's flyer). Offers are fresh when they were fetched successfully **on a day inside the current offer week** of that chain (the note's front matter records the fetch day and the week it covered). Preview rows of the next week, which the Aldi Nord page also shows, are stored and used from their From date, but they **never make the offers fresh**: only a fetch in the current week does, so a note holding next week's preview does not hide a missing current week. Until alone decides nothing. A Sunday, a holiday or a week without offers is not stale before the week changes; the new week starts the next Monday. Regular prices are fresh for a list item for 30 days (setting, "freshness setting" below). **Only a row of Kind `regular`, or a remembered miss, makes a list item's regular price fresh; a row of Kind `earlier` never does.** An offer with a "statt" price therefore does not stop the product page from being read: the `earlier` row is a stopgap, the page gives the real regular price.
- **The button "Preise holen" (Fetch prices)** on the plan page and the Stores page fetches, for every store with a chain, the offers when they are not fresh, and regular prices for list items that have no fresh `regular` row and no remembered miss, within the run budget. It may be pressed at any time, also after `blocked` or `changed`, and fetches then again.
- Engineer decision 01.12.2026, to be confirmed by the owner: because the owner wants no effort, the **first-run confirmation** (hosts, download sizes below, postcode or market id goes to the chain) contains a checkbox with the wording the owner's decision gave, "Preise automatisch holen, wenn ich den Plan öffne und sie älter als 1 Tag sind" (fetch prices automatically when I open the plan and they are older than 1 day), checked by default once the user has confirmed. The confirmation appears only after the first click on "Preise holen". A setting turns the automatic fetch off. The dialog says under the box exactly what it fetches: **this week's offers when the offer week changed since the last fetch (per chain, see "Offers are fresh"), and regular prices for list items whose `regular` row (never an `earlier` row) is older than the freshness setting (default 30 days) or missing**; "older than 1 day" is the limit of tries, not the freshness: with the rules below a store is asked at most once a day, and only when something is due.
  - **Volume.** The automatic fetch uses the offer budget of the button (6 MB per store) but a smaller one for regular prices (4 MB per store and day, initial values), because a changing list makes something due on almost every day. In steady state, with the page addresses stored, each list item is read about once in 30 days, so a list of 30 items costs about one product page a day per store (0.2-1.8 MB for Aldi Nord) and the 4 MB is a ceiling, not the usual case; the first days after a new store or a new list cost more, up to the ceiling per day. The first-run notice names these figures and the box is described with them; the user can untick it.
  - **At most one automatic try per store and day** _(per chain from 02.12.2026, see below)_, whatever the result (the last attempt in the note counts, and the day of the last automatic try is also kept per device, so an unreadable note does not cause a try on every opening). After `blocked` or `changed` there is **no automatic fetch for 7 days**, only the button. While the device is offline (`navigator.onLine` false) nothing is tried and nothing is recorded. A store the chain refused is therefore not asked again on every opening.
  - **What counts as opening the plan:** a tap on the button "Plan" on the shopping list, which opens the shopping plan page (`shopPlan`; there is no ribbon icon, command or tab for it, and the meal plan page `plan` does not count), and any later button that the plugin adds to open that page. **Back and Esc do not count**, whether they return to the plan from Stores & prices or Cards, or leave it. Also not: a workspace restore, `openOnStartup`, a re-render of an open plan page (after sync or a change of the list), or a plugin reload. The wording in the dialog and the labels says "Einkaufsplan" / "shopping plan".
  - **Per device.** The confirmation and the automatic-fetch switch are stored per device (like `whatsNewSeen`, through `localStore`), not in the synced `data.json`. Each device therefore shows the first-run notice, including the mobile data notice, once before it fetches by itself.
  - **Consent.** The pre-ticked box makes the consent a confirmation of a preset, not an active choice. The owner is asked explicitly whether this is acceptable or the box should start unticked (open point). _(decided 02.12.2026: the owner approved the automatic fetch on opening the plan as built in draft #297, see below)_
  - **AGENTS.md, developer guide and README.** The hard limit "no network access the user did not start" is read as: a fetch that starts from the user's explicit tap on "Plan", after the first-run confirmation, counts as started by the user. The PR that ships the automatic fetch adds one clarifying sentence to AGENTS.md (like the card numbers in this ADR), to docs/developer-guide.md and to the README sentence "only uses the network after an action from you", together with the README "Network use" entry. Without the owner's confirmation of this decision, that PR does not ship the automatic fetch. _(confirmed 02.12.2026, see below)_
- Never at startup, on a timer or in the background.
- The plan shows a banner when offers are from a past week.
- **Mobile data** (Engineer decision, to be confirmed): allowed everywhere, with the first-run notice. The notice states: offers about 1-4 MB per store and week; _(figures per store: superseded 02.12.2026, now per chain, see below)_ regular prices in steady state about 0.2-2 MB per store and day, about 4 MB per store and day on the automatic fetch and 12 MB per run on the button (initial budgets), fetched automatically at most once a day and only while due, or on the button; the worst case of the automatic fetch is therefore about 120 MB a month for a store such as Aldi Nord or Globus; the Penny store search about 4 MB once, and when a Penny store is fetched, about 4 MB for the market list once per Penny week and store (see "Request limits"). Figures are body sizes as read, not the compressed transfer.
- **User-Agent** (Engineer decision, to be confirmed): Obsidian's normal User-Agent only, never a browser imitation. _(for the chains' pages this stands; the map tiles and Overpass send an honest own User-Agent, see below)_ A refusal means "not available".

### Errors

- A refusal (401, 403, 429, 503, a challenge or "access denied" page) is shown as "not available". It is never retried with other headers, cookies or addresses, and the last prices are kept with their date. The attempt and its result (`blocked`) are written to the note's front matter, no rows. A refusal of any request of a run, the preview of next week included, makes the whole result `blocked` (the store is paused for 7 days), and no further request goes to that host in the run. A timeout, lost connection or oversized answer on one product page or search of a regular-price run keeps the rows and misses read so far (`partial`); with none read yet it counts as it is (no connection is a gap, an oversized answer `changed`), and a gap or a regular part that read no row and no miss asked nothing, so remembered misses stay.
- A refusal (`blocked`), a changed page (`changed`) or an error in either part of a store's run, and no connection or a timeout as the whole result of the offers part (`offline`), void the run: no rows of any part are written, only the attempt, and the earlier rows stay. A cut keeps its rows: a cancel, a timeout, the request limit, a spent byte budget or a lost connection on a page that the chain got by without (`partial`), and no connection in the regular part after offers that gave rows (a gap: the offers are written, the regular prices are asked again next time). Only a cancel and a timeout end the whole run of a chain (no further request to it); a spent byte budget or a lost connection on an offers page does not stop the regular prices, which have a budget of their own.
- A page that no longer parses, or yields fewer than 30% of the baseline count, writes no rows (result `changed`) and asks for an update. **Way out:** the baseline is forgotten after 28 days without a successful write, and with a new parser version; the next fetch then accepts any parse of at least 5 valid rows. So a retailer that really shrank its page does not block the store for good.
- Parsed text is untrusted: lengths capped, `defuse` and `LINE_START` applied, pipes escaped, numbers and dates validated, only same-host paths built by the code followed. Hostile fixtures are in the tests.

### Stage 1 changes

These are decisions of this ADR; the implementation is #276.

Engineer decision 01.12.2026, to be confirmed by the owner (Refs #238; the owner's question 10 of the price design is still open): the owner wants nothing typed that the plugin can fetch, so Stage 1 is trimmed in the UI without losing data.

- The store form has no distance field and the plugin no longer writes the `Distance` line. A `- Distance: <km>` line written by hand in the note is still read, kept and used.
- Travel is unchanged in the planner: it counts only when every candidate store has a distance (one way, doubled, times the cost per km). _(superseded 02.12.2026, see below)_ For most users no store has one, so travel is ignored.
- **Cost per km** (default 0.30 EUR) is not in the main settings. It stays under "More" in the settings, shown while any store has a `Distance` line or the stored value differs from the default, so a user who still has distances (or set a value in 1.2.0-beta.4) can see and change it. The stored value is read as before.
- The plan's note about missing distances appears only in the mixed case (some stores have a distance, others not); it names the stores without one and the line to write. When no store has one there is no note.
- The **cost per extra store** (default 2 EUR) moves under "More" in its settings group.
- The detour hint compares the per-store cost, plus the trip cost where travel counts, with what the items cost at that store.
- The manual price form is behind a secondary button "Price by hand". The empty-state texts no longer tell the user to type prices.

### Plugin writes added

architecture.md lists them when the implementing PRs land:

- in the Stores note, the lines `Chain`, `Market`, `Region`, `Prices` and the product-choices table; _(superseded 02.12.2026, see below)_
- the notes in `Preise/` / `Prices/`. The file name is the store name with the characters `\ / : * ? " < > | # ^ [ ]` replaced by a space, spaces folded and trimmed; if two stores give the same name, the market id is appended. When the user renames a store in the view, the plugin renames its note (`fileManager.renameFile`, so links follow), changes the `Prices:` line and the Store cell of its rows in "Product choices". When the user removes a store, the plugin trashes its note (`fileManager.trashFile`, the user's trash setting) and removes its rows in "Product choices". A note in `Preise/` whose store is gone by other means stays and is not touched; it is never read for a plan. Nothing else in `Preise/` is renamed or deleted.

The checklist for every parser PR stands (terms and robots rules quoted in the PR, README "Network use" with hosts and what is sent, SECURITY.md), plus a check that the request works with `requestUrl` on desktop and mobile (desktop verified for Aldi Nord in Obsidian 1.15.1 on Linux; the mobile check is pending and is on the owner's device test list).

### Consequences of the amendment

- Regular prices from the retailers' pages exist only for Aldi Nord and Globus. _(Aldi Süd and Fristo add prices, and reference prices fill gaps: see below)_ Penny and Kaufland gain regular prices slowly through earlier ("statt") prices (kept as `earlier` rows across weeks), receipts and hand entry. Until then, plans lean towards chains with known prices, and the plan says so.
- Offer pages of 1-4 MB per store and week and product pages for regular prices (about one a day per store in steady state, about 4 MB a day automatically) matter on mobile data; the budgets, the stored page addresses and the once-a-day rule bound it, and the notice gives the figures.
- Parsers break when retailers change their pages; the fixtures and the "page changed" state keep this visible.

## Amended 02.12.2026: prices per chain, stores as route stops

After testing 1.2.0-beta.5 the owner changed the direction of the shopping plan (#238). This amendment records his input, the decisions the Engineer derived from it and the sentences above that no longer hold. The status stays Accepted. Where the older text and this section differ, this section binds. Every number is an initial value or a measurement of 02.12.2026 as stated; the rule on numbers in "Request limits" applies.

### Owner input of 02.12.2026

These are decisions of the owner:

1. **Phone layout.** A recipe with a very long name must not widen the shopping list page (a bug, fixed separately).
2. **Chains, not stores, carry prices.** Chains have almost the same offers everywhere. Concrete stores are only for route planning. Precision per store is not needed.
3. **Price almost all ingredients.** The plan priced 1 of 17 items.
4. **Amounts.** The total per ingredient must at least be reached, also for cups, teaspoons and the like, and the cheaper pack option must be found (500 g needed: 2 x 250 g on offer against 1 x 500 g).
5. **Map and route.** Stores on an OpenStreetMap map inside the plugin, loaded only when opened, selectable on the map, the route of the plan visible, and a button that opens the route in Google Maps.
6. **Minimum input.** Without stores and without a location, a hint says what is needed: some stores, or a location so that all recognizable stores nearby are taken automatically.
7. **Radius.** A distance the user is willing to drive (no Kaufland in his town, one 15-20 minutes away).
8. **Chains in use:** Aldi Süd, Lidl, EDEKA, Kaufland, Penny, Globus, REWE, dm, Rossmann, Netto, Fristo.
   - **Lidl: yes, including its flyer PDF.** The PDF is read in memory only and never stored.
   - **EDEKA: out for now.** The terms of use forbid automated reading. Checked on 02.12.2026, "Nutzungsbedingungen für Inhalte von EDEKA.de" (stand November 2026), section 2 "Automatisierte Zugriffe und Webscraping": "Das automatisierte Auslesen, Abrufen, Erfassen, Extrahieren, Speichern, Vervielfältigen, Strukturieren oder anderweitige Verarbeiten von Inhalten dieser Website mittels automatisierter Verfahren, insbesondere durch Bots, Crawler, Scraper oder vergleichbare technische Mittel, ist ohne vorherige ausdrückliche Zustimmung von EDEKA nicht gestattet." The section names storing extracted data in own databases explicitly. The owner was informed and may decide again later (for example after asking EDEKA for consent).
   - **Portals stay out** (principle 1 and 4 stand).
   - **REWE, Netto and Rossmann are blocked by bot protection** (REWE: 403 with a Cloudflare managed challenge; Netto: 403 Akamai; Rossmann: a Fastly "Client Challenge" page, and its robots.txt disallows `ClaudeBot`). A challenge is never solved or circumvented; they show as "not available".
   - **dm has no plain prices** (the pages are an 11,192-byte JavaScript shell; prices only through internal services, which stay out).
9. **Automatic fetch when opening the plan: approved** (draft #297). This answers the open question "auto-fetch" of the amendment "fetched prices" (the consent point under "When" and the sentence that the PR does not ship without the owner's confirmation). It is decided; the rules of "When" stand, except that their keys become per chain (D14).

### Engineer decisions

They stand until the owner says otherwise. The ones marked **(Engineer choice, to be confirmed by the owner)** go beyond what he said and are listed again at the end of this block. The measurements are in the research notes of round 10 (verified findings with file and line), summarised here.

**D1. Prices per chain (replaces "one note per store").**

- One plugin-owned note per chain, `Preise/<Chain>.md` (`Prices/`), named by the chain's display name. No name clashes, no market id in the name, no `- Prices:` link, no renaming or trashing that follows a store.
- It is fetched with **one representative market or region**: the nearest used stop of that chain to home, or one the user pins ("prices from here"). The note's front matter (chain, market, region) names it.
- Store-level differences are accepted as an approximation, as the owner said. Measured:

  | Chain     | What one id has to name                                                                     | Difference between stores nearby                                                                                                                                                                                                                                        |
  | --------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Aldi Nord | nothing (national)                                                                          | none                                                                                                                                                                                                                                                                    |
  | Aldi Süd  | nothing (one flyer edition per week; `prospekt.aldi-sued.de/` redirects to the current one) | none known; per store deviations are possible according to ALDI's `llms.txt` but cannot be checked                                                                                                                                                                      |
  | Lidl      | `offerRegion` (16 regional variants plus national `0`; a store with `null` takes `0`)       | none inside a region                                                                                                                                                                                                                                                    |
  | Penny     | `sellingRegion` (44 regions)                                                                | around 300 random markets: within 20 km 1 region 133 times, 2 regions 100 times, 3 regions 46 times, 4 regions 19 times, 5 regions 2 times; within 10 km 1 region 215 times, 2 regions 68 times, 3 regions 17 times. How many offers two regions share was not measured |
  | Kaufland  | one store (`DE<nr>`)                                                                        | 93-98% of a store's offers are on the default page                                                                                                                                                                                                                      |
  | Globus    | one store code                                                                              | 48 price differences in 498 shared articles (Bochum against Dudweiler, 01.12.2026)                                                                                                                                                                                      |
  | Fristo    | one market                                                                                  | 15-18 of 17-20 items shared between markets                                                                                                                                                                                                                             |

- Hand-only stores (no chain, for example a local shop) stay candidates through the price book.
- A change of the representative market keeps regular and earlier rows and the misses (today the whole note is dropped); only the offers are fetched again.

**D2. Place and radius (replaces "never an exact location").**

- The Stores note's front matter holds the **place** as typed and confirmed (postcode and/or town), its **coordinates rounded to 2 decimals** (about 1 km; the centroid of a postcode or town, never a street address) and the **radius** in km. Front matter keys follow the plugin's bilingual pattern (both languages read, the note language's key written). The note syncs, so phone and desktop share the place.
- The radius is chosen from the chips 5, 10, 15, 20 and 30 km, default 15 km, shown with "ca. N-M Min. mit dem Auto" (straight line times 1.3, at 60 to 40 km/h: 5 km 7-10 min, 10 km 13-20, 15 km 20-29, 20 km 26-39, 30 km 39-59). 15 km covers the owner's "15-20 minutes" (10-13 km straight line). km is the honest unit because the plugin has no road network.
- No street address of home is asked for or stored; the position stays at postcode level.

**D3. Geocoding with Photon (Engineer choice, to be confirmed by the owner).**

- One request to `photon.komoot.io/api/` when the user saves the place, bounding box Germany (`bbox=5.8,47.2,15.1,55.1`), `lang=de`, a few hits of about 300 bytes in total. The user picks among the hits (a town name such as Hamm gives three places).
- Photon asks only to "be fair" (extensive use is throttled, no guarantee of availability); it has no numeric limit and no User-Agent rule. Attribution "data © OpenStreetMap contributors" appears with the map.
- **Not Nominatim**, although it gives the same point: its policy requires that apps "can switch the service at our request at any time … without requiring a software update", which a plugin without remote configuration cannot do, and it has a clause against apps built into or generated by "no-code, low-code, or vibe-coding platforms".
- Without a geo host, the centroid of the postcode from the store lists already read is the **offline fallback** (leave-one-out test with 4373 stores in 2912 postcodes: same postcode median 1.4 km, p90 3.4 km; only the 3-digit prefix median 10 km, p90 25 km). It is too coarse to be the main way and cannot resolve a town name.
- Optional on mobile: "Meinen Standort nehmen" through `navigator.geolocation`, rounded to 2 decimals before it is stored. It works from Obsidian Mobile 1.11 and not on desktop; not verified on the owner's iPhone.
- What leaves the device: the typed text and the IP address go to komoot, only on that tap.

**D4. Stops, for the route only.**

- The Stores note gets a section `## Filialen` / `## Branches` with a table `| Kette | Filiale | Adresse | Koordinaten | Id | Nutzen |` (English `| Chain | Store | Address | Coordinates | Id | Use |`). `Nutzen` / `Use` is `auto`, `ja` / `yes` or `nein` / `no`. Coordinates have 5 decimals (public facts about stores). A stop carries **no prices**.
- The radius search (D5) writes the table in one write; the user switches `Use` in the list or on the map. The heading is reserved like the other plugin headings and is never read as a store.
- Legacy `## <Store>` sections with `- Chain:` / `- Market:` are read as stops until the migration (D15).

**D5. Radius search "Läden in der Nähe" (Engineer choice for the Aldi Süd part, to be confirmed by the owner).**

- Only on the user's tap, from the chains' own lists with plain GET requests, on hosts already used where possible. Sizes measured on 02.12.2026:

  | Chain     | Source                                                                                                 | Size                                                               | Coordinates                                                                                                                                                    |
  | --------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Penny     | `/.rest/market` (the existing list; the parser now keeps `latitude`/`longitude`)                       | 3,856,213 bytes, 2134 markets, 2133 with coordinates               | yes                                                                                                                                                            |
  | Aldi Nord | `/filialen-und-oeffnungszeiten.html`, `__NEXT_DATA__`                                                  | 1.81 MB, 2240 stores                                               | yes, all                                                                                                                                                       |
  | Kaufland  | the sitemap `/.sitemap.xml` for the towns, then the store files `/.klstorebygeo.storeName=DE<nr>.json` | 1,516,339 bytes, 789 stores; each file about 400 bytes             | yes, in the store file                                                                                                                                         |
  | Lidl      | `/s/de-DE/filialen/<town>/` for the build id, then `_payload.json`                                     | 24 KB and 8.6 KB per town; includes nearby towns up to about 22 km | yes, with `offerRegion`                                                                                                                                        |
  | Fristo    | `/angebote-maerkte/marktfinder/` (inline list)                                                         | 32 KB, 238 markets                                                 | yes (the page's `geo` markup of a market is wrong; the list is right)                                                                                          |
  | Globus    | the two existing pages                                                                                 | 168 KB and 306 KB, 60 stores                                       | no: postcode centroid as a pre-filter (32 of 60 postcodes have one, median 1.9 km), then one Photon request per store inside the radius, which hit within 70 m |

- A full search with the four older chains is about 8 MB plus about 15 small requests. It is bounded and runs only on the tap, never in the background.
- **Kaufland** keeps its limits: the store finder `/.klstorefinder.json` is disallowed by robots.txt and stays unused (also `Disallow: /*.klstorefinder*`). Candidate towns are the towns with coordinates from the other lists inside the radius plus 5 km, at most 40 store files per search.
- **Aldi Nord is offered only where it is** (Engineer decision): a store within the radius (falling back to 25 km). Otherwise it is hidden with the reason "Aldi Nord hat hier keine Filialen, hier ist Aldi Süd". Measured nearest store: Singen 325 km (no store within 25 km), Frankfurt 63.5 km, Mainz 74.7 km, Köln 24 km, Gießen 14 km, Düsseldorf 12 km, Kassel 1 km. Reference prices (D9) are a separate matter.
- **Aldi Süd stores** are blocked on every ALDI host (403 from Akamai on robots.txt, `/filialen`, the sitemap and `filialen.aldi-sued.de`). Best effort: **one query to OpenStreetMap Overpass** for the brand ALDI SÜD around the place. A failure is tolerated; then the user adds the Aldi Süd stop by address (Photon) or by a tap on the map. Overpass answered 31 of 32 Aldi Nord stores inside 20 km around Hamm, but returned 502 "at capacity" on the first try; its policy allows under 10,000 queries and 1 GB per day and says commercial use should use own servers. The query sends the rounded place coordinates and the radius, and the plugin's honest User-Agent (see D6).
- EDEKA, REWE, Netto, dm and Rossmann are not searched. The search panel says why in one line.

**D6. Map (Engineer choice, to be confirmed by the owner).**

- A **self-written minimal slippy map**; no Leaflet. Leaflet is about 42 kB gzip plus CSS and a change to THIRD_PARTY_NOTICES.md; the own map is estimated at 600-750 lines in four to five files and 3-5 kB gzip (estimates). No new dependency.
- Tiles from `tile.openstreetmap.org` (OSMF tile policy read on 02.12.2026):
  - Tested: a browser-like or default User-Agent without a Referer gets the 403 "Access blocked" tile (HTTP 200, 6725 bytes, header `x-blocked`); an honest app User-Agent without Referer gets real tiles. The tiles are therefore loaded with `requestUrl` and the User-Agent `BetterCooking/<version> (Obsidian plugin; +https://github.com/JakobBolenbach/better-cooking)` (distinct and stable, as the policy asks), turned into blob URLs.
  - A memory cache that honors `Cache-Control` (about 150 tiles at most, object URLs revoked), only the tiles in view, no prefetch, two to four requests at a time, pending ones dropped on pan or zoom. The one-second pause per host of the chain requests does not apply to tiles; the policy has no per-second rule, only "no bulk" and "no pre-emptive fetching". Own host allowlist for `tile.openstreetmap.org` only, public addresses only.
  - If `requestUrl` cannot set the header on a platform, the fallback is `<img src>`, with the blocked tile recognized by its size. Not verified in Obsidian on desktop or iOS; it goes into the end-to-end run and the owner's device test.
  - The attribution "© OpenStreetMap" linking to openstreetmap.org/copyright is always visible, bottom right.
  - Other providers: CARTO now needs a key; `tile.openstreetmap.de` needs the operator's consent for apps (from a search summary; the page was not read); Stadia, MapTiler and Thunderforest need keys.
- Loads only after the user taps "Karte"; nothing at opening the page. Dark mode filters the tile layer only. The map handles pointer events with capture and stops propagation, so Obsidian's sidebar swipe does not start; it never widens the page. A list of the same stops sits next to or below it for keyboard and screen reader users.
- The map shows home, the stops (tap switches `Use`), the radius circle and the route in order with numbers.
- What leaves the device: the tile numbers (roughly where the user lives) and the IP address, to the OSMF, only while the map is open.

**D7. Route.**

- Order by brute force over all permutations (at most 3 stops, so 6) with haversine distances. Road km = straight km times 1.3, minutes as a range at 40-60 km/h, always labelled "ca." and "Luftlinie". No routing service (the OSRM demo server is for "reasonable, non-commercial use", FOSSGIS routing needs consent).
- The button "Route in Google Maps" opens `https://www.google.com/maps/dir/?api=1&destination=..&waypoints=..&travelmode=driving` by a tap, with store addresses (coordinates as fallback). Google's URL limits: no key, waypoints separated by `|`, at most 3 waypoints in mobile browsers (9 elsewhere), at most 2048 characters. So a plan has at most 3 stops. `origin` is left out on mobile, so Maps starts at the phone's real position and no home point is sent; on desktop it is the place text.
- What leaves the device on that tap: the store addresses and, on desktop, the place text, to Google. Not verified whether the link opens the Google Maps app on the owner's iPhone.

**D8. Planner per chain.**

- Candidates are the chains with prices and at least one used stop in the radius, plus the hand-only stores. At most 3 are chosen (setting): coverage first (as before, fewer missing items), then total (items plus travel), then fewer stores. Per chosen chain, the stop that gives the shortest round trip from home.
- Travel is the tour length times the cost per km (default 0.30 EUR) plus the per-extra-store cost (default 2 EUR). A hand `- Distance:` line stays a fallback for a store without coordinates.
- Price rows, "known for n of m", damaged-note messages and product choices are keyed by chain. The Store cell of a hand row or a choice may name a chain, a stop or a legacy store; a stop's or store's name is read as its chain.

**D9. Reference prices "Richtpreis" (Engineer choice, to be confirmed by the owner).**

- For an item that no chain of the plan prices, a chain-neutral estimate from the regular prices of any fetched chain: the Aldi Nord regular catalog (national), Globus regular prices if fetched, Fristo's permanent prices for drinks. It is shown as "≈ … Richtpreis (Aldi Nord)", summed separately ("davon geschätzt") and never takes the place of a chain's own price.
- Why: the owner says chain prices are about the same, and discounters match each other's basic prices. Measured: Kaufland and Penny give offers only; Aldi Nord's sitemap holds 2377 products and finds a page for 48 of 60 common staples; where the owner lives no Aldi Nord store exists (D5), so without this rule most items have no price at all.
- Aldi Nord regular prices may be fetched for this although Aldi Nord is not near the user. The request is national and sends nothing personal. It is a setting, "Richtpreise holen", default on.

**D10. Units (Engineer choice, to be confirmed by the owner for the values).** This amends the Stage 1 and #261 sentences that spoon, pinch and similar units cannot be priced.

- Initial values, all marked "geschätzt": EL 15 ml, TL 5 ml, Tasse 200 ml (German recipes) and cup 240 ml (English), Prise and Messerspitze 0.5 g, oz 28.35 g, lb 453.6 g, fl oz 29.57 ml.
- g and ml convert by a density per ingredient (water, milk, stock and cream 1.0, oil 0.92, flour 0.55, sugar 0.85, butter 0.95, honey 1.4; 1.0 when unknown), also marked estimated.
- Zweig, Stiel, Blatt, Bund, Topf and Handvoll of a herb need at least one pack or bunch.
- The plan never drops a row of an item: every row is converted and added, so the total is at least reached (owner input 4). A row that cannot be converted keeps its item "missing" with the reason.

**D11. Mixed packs.** Per chain and item, a cover-at-least choice over the candidate rows (a small knapsack, at most 24 rows, bounded pack counts) gives the cheapest combination. A plan line may hold several pack parts ("1 x 500 g + 1 x 250 g"). Measured before: for 750 g with 500 g at 1.49 EUR and 250 g at 0.99 EUR the plan took 3 x 250 g for 2.97 EUR, while 500 g plus 250 g costs 2.48 EUR.

**D12. Names.**

- The list name is fixed in `ingredientKey`: a comma or bracket tail is cut at a preposition ("Geflügelfond, aus dem Glas" no longer leaves "aus dem"); "ersatzweise", "alternativ", "wahlweise", "statt", "z. B.", "zB" and "e.g." mark an alternative or an example, not a kind; "pro", "per" and "je" are use words.
- A separate buy name serves matching: preparation participles (gemahlen, gerieben, gehackt) are optional with a bonus when present; alternatives are tried in order. Measured on the real Aldi Nord catalog: the names as written found 0 pages; "Pfeffer", "Muskatnuss", "Walnusskerne" and "Nudeln" each found one.
- Water (Wasser, Leitungswasser, heißes and kaltes Wasser, water) never goes onto the list or into the plan.
- Precision guards come before coverage grows: non-food sitemap slugs (Geschirrspülsalz, Duschgel) never match a food item, and "Milchreis" is not "Reis". The mandatory negative tests of "Matching" stand.

**D13. New chains.** Each parser keeps the checklist (terms and robots quoted in its PR, README, SECURITY.md, a check that `requestUrl` works).

- **Aldi Süd** (offers only, chain-wide, no market id). The main site is blocked (403 Akamai on every page and on `api.aldi-sued.de`); `www.aldi-sued.de/llms.txt` answers 200 and names the flyer's JSON as the preferred machine source.
  - `prospekt.aldi-sued.de/` redirects to the current week; then `spreads.json` and 18 `hotspots_data.json`: 20 requests, about 1.5 MB (HTML 216 KB, spreads 160 KB, hotspots 1.17 MB), 198 products with a price, 58 of them with `discountedPrice`, then `price` is the price before the offer and is stored as an `earlier` row. The suffixes `-op-mp`, `-op` and `-vop` are the current, next and following week, not regions.
  - `llms.txt` asks AI systems for "keine konkreten Preisaussagen auf Basis gecachter Daten" and protects descriptions, images and editorial content. The plugin therefore keeps **facts only** (no descriptions, no images, which the ADR requires anyway), always shows the fetch date, and keeps "prices may vary by store" visible. That the plugin's own on-device plan from a user's own fetch is not such a statement is the Engineer's reading; the owner is asked to confirm it.
- **Fristo** (permanent prices and highlights, per nearest market). `www.fristo.de` answers every page with 200. robots.txt disallows `/typo3/`, `/*?id=*`, `/*cHash` and `/*tx_maerkte_pimain`; the market finder and the market pages are allowed; `/rechtliches/` and `/impressum/` have no clause on automated access (keyword check). A market page lists 17-20 drinks "Auf Dauer günstig" (pack, unit price, deposit, price) in clean HTML, plus two highlights with a validity. The deposit is shown separately and not added to the price. The weekly offers load by JavaScript after a Google geocode and are not available. The market list with coordinates (238 markets) is D5.
- **Lidl** (flyer PDF; owner said yes).
  - Region: the town payload gives each store's `offerRegion`. The overview `endpoints.leaflets.schwarz/v4/overview?client_locale=lidl/de-DE` (14.6 KB, 37 flyers, the regional variants grouped by region) names the regional flyer, and `/v4/flyer` (120 KB) its `pdfUrl` on `assets.leaflets.schwarz`.
  - The PDF is **67.4-83.0 MB** this week (69.6 MB for region 5, 83.0 MB for region 18). A Range request got HTTP 200 with the whole file, so a partial download is not possible. The flyer JSON says `enableDownload: false`: Lidl hides the download button in its viewer although the address is public. The owner was told; he said yes.
  - The plugin loads the PDF **as binary in memory** (never `.text`), with its **own size cap of 100 MB and its own byte budget**, a timeout of about 180 s, and parses it with Obsidian's `loadPdfJs()` (pdf.js 5.3.34; no new dependency). It has a real text layer: 79 pages, 7016 text items, no OCR. Measured on desktop: 2.1 s, peak 288 MB. A phone is estimated at 5-10 s and 300-500 MB peak, **not verified on a device**; it must be tested on the owner's iPhone before release.
  - Parsing: price tokens are paired with names by position and font; the printed unit price (Grundpreis) is a cross-check (price divided by pack should equal it). In the trial 139 rows were consistent, 4 inconsistent and 193 not checkable. Only consistent or high-confidence rows are kept; the rest are dropped and counted in the note.
  - **The PDF is never written to disk.** After parsing the reference is dropped and `doc.destroy()` is called; only the parsed rows go into `Preise/Lidl.md`.
  - Once per region and week: the small overview is read first, and a flyer whose slug is unchanged is not loaded again. Only on an explicit tap, with the size shown first. **Never in the automatic fetch on mobile.** The preview week only on request.
  - Lidl has no regular store prices (the online shop covers non-food, wine and spirits only), so only offers.

**D14. Automatic fetch.** Draft #297 ships (owner input 9). Its per-store keys (the day of the last try, the 7-day pause after `blocked` or `changed`, the notice figures) become per chain in the chain refactor. Lidl is never fetched automatically on mobile.

**D15. Migration of the beta notes (Engineer choice, to be confirmed by the owner).** One explicit action on the Stores page, "Auf Preise je Kette umstellen", which first lists what will change. The beta users are, as far as known, only the owner; data is kept and nothing is merged or dropped silently.

- Store sections with a chain become stop rows; only the owned lines `Chain`, `Market`, `Region`, `Next region` and `Prices` are removed from a section, an emptied section goes, tips and user text stay.
- `Preise/<Store>.md` notes of one chain merge into `Preise/<Chain>.md`: regular and earlier rows by Id with the newest Seen winning, misses as a union with the newest day per key, offers from the note with the newest fetch, the representative market from that note. The old notes go to the user's trash only after the merged note is written. A note without the plugin marker is never touched.
- The Store cells of the price book and of the product choices of chain stores are rewritten to the chain name. Rows are never removed or de-duplicated. Conflicting choices follow the existing rule (a user choice beats an AI choice, then the later row wins) and are listed in the dialog.
- Per-device state needs no migration (region confirmations are already keyed by chain and market; the automatic tries keep one day).
- It ships in the same beta as the chain notes, otherwise `Preise/<Store>.md` would no longer be read.

**Engineer choices, to be confirmed by the owner:** D3 (Photon as geocoder), D5 (Overpass for Aldi Süd stores), D6 (OpenStreetMap tiles, own map, honest User-Agent), D9 (reference prices), D10 (the unit values) and D15 (the migration). Also to be confirmed: the reading of ALDI's `llms.txt` in D13 and, on the automatic fetch, that the box of the first-run confirmation starts ticked as built in #297.

### Hosts and what is sent

The README list "Network use, accounts and privacy" gets these entries in the PRs that ship them. Every request starts with a tap of the user or, for prices, with the opening of the plan under the rules of "When".

| Host                                                              | When                                                          | What is sent                                                                  |
| ----------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `photon.komoot.io`                                                | the user saves a place; a Globus store inside the radius      | the typed place text, or the store's address; the IP address                  |
| `tile.openstreetmap.org`                                          | the map is open                                               | the tile numbers of the visible area, the plugin's User-Agent; the IP address |
| `overpass-api.de`                                                 | the radius search, for Aldi Süd stores only                   | the rounded place coordinates and the radius, the plugin's User-Agent         |
| `prospekt.aldi-sued.de`                                           | fetching Aldi Süd offers                                      | nothing                                                                       |
| `www.lidl.de`                                                     | the radius search and the Lidl region (town page and payload) | the town name in the path                                                     |
| `endpoints.leaflets.schwarz`, `assets.leaflets.schwarz`           | fetching Lidl offers (tap)                                    | nothing; the PDF is about 70 MB                                               |
| `www.fristo.de`                                                   | the radius search, fetching Fristo prices                     | the market's path                                                             |
| `www.aldi-nord.de`, new path `/filialen-und-oeffnungszeiten.html` | the radius search                                             | nothing                                                                       |
| `www.google.com`                                                  | only the user's tap on "Route in Google Maps"                 | the store addresses and, on desktop, the place text                           |

Existing hosts keep their entries; `www.penny.de` is read as before and now keeps the coordinates. The honest User-Agent applies to the tile and Overpass requests only; the chains' pages keep Obsidian's default (D6).

### Plugin writes added

architecture.md lists them when the implementing PRs land:

- in the Stores note: the front matter keys for place, place coordinates and radius; the stops section `## Filialen` / `## Branches` with its table; the one-time migration of D15 (it also rewrites Store cells in the price book and in the product choices);
- the notes `Preise/<Chain>.md`, one per chain, replacing the notes per store (found by the chain's display name, never by a link line);
- the plugin no longer writes the lines `Chain`, `Market`, `Region`, `Next region` and `Prices` in a store section.

### Superseded sentences

Each is also marked above with "(superseded 02.12.2026, see below)".

1. Context, decision 4 (line 16), "never an exact location": now a place at postcode level and a radius; stop coordinates are stored; no street address of home, no GPS unless the user taps it (D2, D3).
2. Stage 1, note "Stores" (line 56), the `Place` line as "a label only, never sent anywhere in stage 1": the place is now sent to Photon on the user's save (D3).
3. Stage 1, price book (line 66), "If there is no usable price for the unit (spoon, pinch, unit mismatch), the store has "no price" for that item": spoons, cups and pinches are converted as estimates (D10).
4. Stage 1, "Stores" (line 76), "since travel is all or nothing it is then ignored for all stores": travel comes from the tour (D7, D8).
5. #261 amendment (line 92), "amounts that cannot be priced (spoons), are dropped": every row is converted and added (D10).
6. Settings (line 95), "Travel counts only when every candidate store has a distance" and "No coordinates, no home position, no routes: the owner wants no exact location": replaced by D2, D7, D8.
7. Stage 2 (line 105), a flyer photo for chains that block plain requests "(Aldi Süd, Netto, REWE)": Aldi Süd is fetched (D13).
8. "Later" (line 117), "Nearby stores via OpenStreetMap, only if the owner wants it": decided (D2-D7).
9. Engineer choices (line 125), "Travel counts only when every candidate store has a distance": see 6.
10. Request limits (line 162), the byte budgets "per store": per chain. The figures of "offers 6 MB, regular 12 MB per run, 4 MB per day" stay as initial values, now per chain.
11. Request limits (line 163), the Penny list "at most once per Penny week and store": per chain.
12. Request limits (line 165), "A 60-70 MB PDF such as Lidl's cannot be loaded this way, which is one more reason it stays out": Lidl has a binary path with its own cap and budget (D13). The 8 MB cap holds for everything else.
13. Sources, Kaufland (line 172), "A user in a village without a Kaufland has to type the nearest town": with a place set, the towns come from the radius search (D5).
14. Engineer decisions (line 181), Lidl "Later; the owner decides": built, owner said yes (D13).
15. Engineer decisions (line 182), "Aldi Süd flyer JSON: not now": built (D13).
16. Engineer decisions (line 179), EDEKA "left out": stands, now with the owner's decision and the quoted clause (owner input 8). Also unchanged: the "Not built" line 174 (REWE, Rossmann, Netto, Marktkauf, dm, EDEKA); Lidl and Aldi Süd are no longer "not built".
17. Markets (line 188), "no geocoding, no coordinates, no distances" and the store section lines `- Chain:`, `- Market:`, `- Region:` and `- Prices:`: replaced by the radius search and the stops table (D4, D5), and the representative market in the chain note's front matter (D1).
18. Storage (line 192), "one plugin-owned note per store": one per chain (D1). Line 194, offers "replaced as a whole ... for that store": per chain. Line 198, "The last attempt per store": per chain.
19. Amounts and prices (line 227), "Unknown prices are never estimated (no guess from another chain's private label)": reference prices are an estimate from another chain, labelled (D9); units are estimated (D10).
20. One pool (line 229), the supersede rule "per store and list item key" and "Per store, the plan says for how many items prices are known": per chain.
21. When (line 233), "Per-store state": per chain. Line 238, "At most one automatic try per store and day": per chain. Line 245, the mobile figures "per store": per chain; the notice names the new reads too.
22. When (line 241), the open point on consent, and line 242, "Without the owner's confirmation of this decision, that PR does not ship the automatic fetch": decided on 02.12.2026 (owner input 9).
23. When (line 246), "Obsidian's normal User-Agent only": still true for the chains' pages; tiles and Overpass send an honest own User-Agent (D6).
24. Stage 1 changes (line 262), "Travel is unchanged in the planner: it counts only when every candidate store has a distance": see 6.
25. Plugin writes added (lines 273-274): the file name is the chain's display name, with no rename or trash that follows a store, no `Prices:` line; see above.
26. Consequences of the amendment (line 280), "Regular prices ... exist only for Aldi Nord and Globus": Fristo adds permanent prices, Aldi Süd and Lidl add offers and `earlier` prices, and reference prices fill gaps.

### Consequences of this amendment

- The plan can price most ingredients, with labelled estimates (units, densities, reference prices). The owner sees how much of a total is estimated.
- The plugin holds a home place at postcode level in the Stores note, which syncs, and stop coordinates. A vault in a public repository exposes the area, as it already exposes store addresses and card numbers; the docs say so.
- Three new third parties receive requests on the user's tap or while a map is open (komoot, the OSMF, Overpass), and Google on the route tap. The README lists them before the PRs ship. The hard limit "no network access the user did not start" is kept: the radius search, the place save, the map and the route are taps.
- Lidl needs a 70 MB download on a tap; the first one on a phone costs mobile data and memory. The plan says so before it starts and never does it by itself on mobile.
- Store-level price differences (Penny regions, Kaufland and Globus per store, Fristo markets) are not shown; the plan says "prices of the chain, from market X".
- Chain-wide notes halve the traffic for a user with two stores of one chain (Aldi Nord's regular prices are no longer fetched twice) and delete most of the follow-the-store code (`priceCatalogNames`, `follow`, `trash`).
- The tile path needs its own transport and a documented exception to the one-second pause per host; a block by the OSMF would leave the map empty, and the list of stops and the route link keep working.
- Aldi Süd stops depend on Overpass or on the user; without them the Aldi Süd offers still work, only the route has no Aldi Süd stop.
- The migration is one-way and runs only on the user's tap. The wave of implementation PRs (geo core, Stores model and chain notes with the migration, radius search UI, map, route, planner) follows after this amendment is merged.
- Not built, and the reason stays visible in the UI: EDEKA (terms), REWE, Netto and Rossmann (bot protection, never circumvented), dm (no plain prices).
