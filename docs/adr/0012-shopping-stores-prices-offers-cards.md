# 0012: Shopping: stores, prices, offers and loyalty cards

- Status: Accepted
- Date: 2026-12-01 (proposed 2026-11-30)
- Decided by: Jakob Bolenbach

## Context

The shopping list (`src/shopping.ts`) merges ingredients and can put items into `## <Store>` sections (setting "Stores"). Issue #12 asked for lists per store and a price comparison; on 30.11.2026 the owner asked for more (#238): offers from flyers like the app kaufDA, suggestions by preference, loyalty cards at the till like Stocard, tips for loyalty customers, and the list grouped by aisle (#233, done).

On 01.12.2026 the owner narrowed the goal (decisions in issue #238):

- **Private use.** The plugin stores nothing at the developers'. Data is fetched for the user on their own device and kept in their own vault as a comparison, to build a shopping plan.
- **The shopping plan comes first.** For the items on the list, a cheap plan that works in practice. What counts is the better price, whether offer or regular price: an Aldi flyer price of 1.50 EUR loses against a Lidl regular price of 1.40 EUR. The goal is getting prices, not showing flyers.
- **A catalog page** for browsing flyers is for later and for the app (#16). Low priority; only if it falls out on the side.
- **Stores are the user's business.** The user says which stores are near or where they usually shop, or, more complex, names a place with postcode (Berlin, Hamburg), never an exact location. No chain is preferred by the developer.
- **Planner:** with only some stores chosen, a breakdown of what to buy in which store; or a plan with as few stores as possible, because every store costs travel, time at the till and fuel. Default at most 3 stores; everything adjustable.
- **Loyalty cards** live in a synced note, not in per-device secret storage, and can carry a photo (some places, such as DHL stations, take only the barcode or the typed number, not a QR code).
- **One note "Stores"** for stores, prices and tips.

The planned app (#16) should be able to reuse the pure parts. It should be practical and cleanly built, without over-engineering.

Research on 30.11.2026 (sources in issue #238):

- **Where prices can come from.** kaufDA (Bonial) and marktguru have no public API open to us; marktguru's terms forbid automated reading. Open-source clients for them, for REWE (client certificates from the app) and for Lidl Plus (app login) use private access. The legal position (Engineer's assessment, accepted by the owner as the way to build, not legal advice):
  - Prices, product names and validity are facts and free.
  - The **collections** of the portals (kaufDA, marktguru, onlineprospekt.com, Flipp and others) are protected: database right (§87b UrhG; the private-copy exception does not apply to electronic databases), their terms of use, and technical protection of app APIs (§95a UrhG).
  - The portals have contracts with the retailers; we do not. The risk would be the owner's as publisher of a public plugin, even if each user acts privately.
  - Product photos and flyer images are protected (§72 UrhG).
  - Low risk: one request started by the user to the **retailer's own public offer page**, facts only. Penny publishes schema.org data with a "Nur mit App" (app only) mark; Aldi Nord embeds its offers in the page. Aldi Süd, Kaufland, Netto and REWE answered 403 to a plain request.
- **Regular prices are in no flyer.** A plan that compares regular with offer prices needs them from somewhere else: a photo of the **receipt** read by the user's own AI, manual entry, and tips. Open Prices (Open Food Facts) is an open source of prices by product barcode; its coverage of German supermarkets is unknown and has to be evaluated (the data is ODbL: attribution and share-alike apply to a database we would redistribute, which we would not).
- **The "rea" approach** (github.com/morluto/rea): study a feature of someone else's app, then build an own version; its rules exclude getting around authentication or protection. kaufDA and marktguru inspire features, not the data source.
- **Loyalty cards.** A static barcode works at the till for PAYBACK (EDEKA, Netto, dm and others) and for existing Kaufland cards. Lidl Plus shows a static QR code. REWE Bonus, PENNY, the Netto app and Rossmann are app only or use changing codes; there the honest entry is "open the app". DeutschlandCard ended on 30.11.2026. The barcode type of each card is not documented reliably, so the user picks it.
- **Algorithm.** Once the stores are fixed, each item goes to its cheapest store of the set. With at most 8 candidate stores all store sets can be enumerated exactly in milliseconds (about 61k steps for 60 items over all sets, about 14k with at most 3 stores).
- **QR code.** An encoder needs Reed-Solomon codes, mask selection and format information: a few hundred lines of own code that must be tested against reference codes. `qrcode-generator` (MIT, about 20 KB minified, no dependencies) is the usual small choice.

## Decision

The work comes in stages. Stage 1 works fully offline and is already useful. Prices arrive in stage 2 and 3, always on the user's click and always into the user's own vault.

### Principles

1. **Not done:**
   - private APIs of aggregators (kaufDA, marktguru) or of retailer apps (REWE, Lidl Plus, EDEKA);
   - fetching from aggregator portals at all (kaufDA, marktguru, onlineprospekt.com, Flipp and similar), also with a click;
   - logging into loyalty accounts to read coupons;
   - any server of ours that collects, stores or relays prices, stores or cards;
   - flyer images or product photos from the web.
2. **Data stays with the user.** Prices, stores and cards are kept in the vault. Nothing is sent to the developers. A request leaves the device only when the user starts it, and every new address is listed in the README ("Network use, accounts and privacy") before it ships.
3. **Facts only.** Name, price, unit price, unit, validity, app-only mark, store, source and date. The price book does not distinguish offer from regular price when comparing: the lowest valid price wins. An offer carries its end date and is ignored after it; a regular price carries the date it was seen.
4. **A portal as a source is not ruled out forever, but it is not ours to decide here.** If the owner later wants one, that is his decision as publisher and comes as an addendum to this ADR.

### Stage 1: offline (now)

1. **One note "Stores"** (setting "Stores note", default `Läden.md` / `Stores.md` next to the shopping list) for stores, the price book and tips:
   - one `## <Store>` section per store, with the lines `- Place: <town and postcode, optional>`, `- Distance: <km, optional>` and `- Aisles: <categories in aisle order, optional>`;
   - a table `| Item | Brand | Price | Amount | Valid until | Seen |` as the price book (price per pack or per amount; `src/shopAmount.ts` turns it into a price for the needed amount);
   - free `- Tip: …` lines, for example "Lidl Plus: activate the fruit coupon".

   It is readable and editable by hand and syncs like the shopping list. The plugin writes only the lines and table rows it owns; architecture.md lists them. The existing "Stores" setting (words per store) moves into this note and keeps working. The labels are written in the note language, like other notes.

2. **Stores** are entered by the user: names, optionally a place with postcode, optionally a distance. No store list is built in, no chain has a priority, no exact address or coordinates are needed. Searching stores via OpenStreetMap is **optional and later**, only if the owner wants it (stores are his business), with attribution and a click.
3. **Planner** (`src/shopPlan.ts`, pure), two modes:
   - **Chosen stores:** the user picks the stores; the result is a breakdown of what to buy in which store (each item in its cheapest chosen store, items nobody sells listed as missing).
   - **Fewest stores:** the planner tries every set of up to the maximum number of stores and ranks the plans by total cost, and shows what an extra store saves.

   Settings, all adjustable: maximum number of stores (default 3), extra cost per store (default 2 EUR, the first is free), cost per km (default 0.30 EUR), brand "any" or "same", with or without app-only prices. A distance is optional: the user may enter a distance per store or a rough value ("about 3 km"), which is counted there and back. **Without any distance the cost per store drives the plan**, and the plan says that the route is not counted. Coordinates are not needed; they stay possible as an advanced option (a pasted map link) for the shortest round trip over several stores.

4. **Loyalty cards in a synced note** (setting "Cards note", default `Karten.md` / `Cards.md`):
   - one `## <Card>` section per card with `- Number: …`, `- Type: EAN-13 | EAN-8 | Code 128 | QR | app` and an optional photo as an embedded image (`![[…]]`);
   - the view shows a card full screen on white, as barcode (`src/barcode.ts`), as QR code, or as the photo; the photo is the way for places that read neither QR nor the app. The number is shown in clear text to type in. For app-only programs the card shows "open the … app".
   - **Why this does not break the hard limit "secrets only in Obsidian's secret storage".** A card number is an identifier that is shown to the cashier at every till and printed on the card, not a credential. It opens no account and no login; no passwords, PINs or tokens are stored in the card note. Secrets in the sense of AGENTS.md (API keys, tokens, passwords) stay in secret storage. The owner decided that per-device storage would be annoying (a card entered on the PC is missing on the phone), so cards sync like every note.
   - **Warning in the docs (user guide and settings):** the card note and the photos are synced like every note. If the vault is in a public Git repository or a shared folder, the card numbers are public. Keep the vault private or put the card note outside the synced and shared part.
5. **QR code with the dependency `qrcode-generator`** (MIT, about 20 KB minified, no dependencies). Reason: a correct QR encoder is a few hundred lines with Reed-Solomon and mask logic that we would have to write and verify against reference codes; the library is established, small and only used on the card screen. The cost is about 20 KB in `main.js`, which is acceptable on mobile next to the rest of the bundle. It is the one new runtime dependency of this ADR; the implementation PR adds its notice to THIRD_PARTY_NOTICES.md, which this ADR authorizes. EAN-13, EAN-8 and Code 128 stay in own code.

### Stage 2: prices from the user's own AI

- **Receipt photo.** The user photographs a receipt; the user's own AI (the existing setting) reads the lines into price book rows (item, price, store, date). The price book gets better with every purchase. Always shown for review before it is written.
- **Flyer photo or page.** A photo or text of a flyer goes to the user's own AI; the result goes into the price book with its validity. This is also the way for chains that block plain requests (Aldi Süd, Kaufland, Netto, REWE).
- Manual entry of a price stays possible everywhere.

### Stage 3: offers from the retailers' own pages, on click

- A button "Load offers" per chain makes one request to the chain's own public offer page. Penny first, because it publishes machine-readable data; then Aldi Nord. Each chain is parsed behind an `OfferSource` interface (pure parser with fixtures, thin fetch layer), keeping name, price, unit price, validity and the app-only mark, with a link to the page and no images. A chain that refuses the request is shown as "not available", never worked around.
- App-only and coupon offers are marked and also appear as tips.
- **Open Prices (Open Food Facts): to evaluate.** If its German coverage is useful, it is a further source for regular prices by barcode on click (ODbL licence: attribution, and the data is only used locally, not redistributed). Decided after a trial, as an addendum.

### Later

- **Catalog page** (browsing flyers): for the app (#16) or later in the plugin; only if it falls out of the price book on the side.
- **Nearby stores via OpenStreetMap:** optional, only if the owner wants it.

## Consequences

- Stage 1 needs no network and no account: the stores note with prices and tips, the planner, and the cards. A plan is only as good as the price book; the first plans are for users who enter or scan prices (stage 2).
- Coverage like kaufDA is not reached on purpose, for legal reasons. Regular prices come from receipts, so the price book fits the user's own shops and improves with use.
- Receipt and flyer photos go to the user's own AI only on their click, like other imports (ADR 0005).
- The pure parts (planner, barcodes, pack amounts, offer parsers) port to the app (#16). A web app cannot fetch the retailers' pages from the browser (CORS); there manual prices and the photo way remain.
- Cards sync to every device, and so does the risk of a public repository; the docs say so.
- One runtime dependency (`qrcode-generator`, about 20 KB) is added.
- Prices, stores, postcodes and card numbers are personal data in the vault, like the shopping list; the developers never see them.

## Implementation notes (draft core in PR #241)

The draft planner, barcodes and pack amounts match this ADR except for:

- **Distance without coordinates.** `ShopStore` needs an optional `km` (distance from home, there and back); `home` must no longer be needed for a route. Coordinates stay optional for the round trip. With neither, km is 0 for every plan and `routeKnown` is false.
- **Unknown distance.** A store without position is currently counted at the average distance of the others; that must become 0 km (the cost per store carries it) or the user's rough value.
- **Chosen-stores mode.** The planner only enumerates subsets and returns `null` for a subset where a store gets no item. It needs a mode with a fixed set (all chosen stores, a store without items allowed) that returns the breakdown.
- **Prices with validity.** `ShopPrice` needs `validUntil` and `seen`; expired prices are ignored. Offer and regular price are compared as one pool (already so; keep it).
- **Limit of 8 candidate stores** stays; the view says when stores were left out.
- **Barcode.** `src/barcode.ts` has no QR code; add a thin wrapper around `qrcode-generator` in a separate file.
