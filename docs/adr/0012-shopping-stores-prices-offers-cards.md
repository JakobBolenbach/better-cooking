# 0012: Shopping: stores, prices, offers and loyalty cards

- Status: Proposed (draft of 30.11.2026, to be decided by Jakob Bolenbach)
- Date: 2026-11-30
- Decided by: Jakob Bolenbach

## Context

The shopping list (`src/shopping.ts`) merges ingredients and can put items into `## <Store>` sections (setting "Stores"). Issue #12 asked for lists per store and a price comparison; on 30.11.2026 the owner asked for more (#238):

- stores and their current offers from the weekly flyers, like the app kaufDA;
- suggestions by preference: the best offer per item with or without the brand, or the cheapest shopping trip including the route and the number of stores;
- loyalty cards kept in the app and shown at the till, like the old standalone Stocard app;
- tips such as offers only for loyalty customers or with an activated coupon;
- the list grouped by category in the order of the aisles (#233).

It should be practical and cleanly built, without over-engineering. The planned app (#16) should be able to reuse it.

Research on 30.11.2026 (sources in issue #238):

- **Offers data.** kaufDA (Bonial) and marktguru have no public or partner API that is open to us. marktguru's terms forbid automated reading outright. kaufDA allows copying only for private use, and its robots.txt blocks its API paths. Open-source clients for them, for REWE (client certificates taken from the app) and for Lidl Plus (app login, imitated app fingerprint) all use private access. That is legally risky:
  - the database maker's right (§87b UrhG; the private-use exception of §87c does not cover electronic databases);
  - terms of use (EU court, Ryanair 2015);
  - circumventing technical measures (§95a UrhG; BGH 2014 on flight booking: plain scraping is fine, circumventing protection is not);
  - §69e UrhG forbids passing on reverse-engineered information;
  - product photos are protected (§72 UrhG).

  Low risk: a single request started by the user on their own device to the **retailer's own public offer page**, for personal use, keeping facts only (name, price, unit price, validity) and no images. Penny publishes its offers as schema.org data with a "Nur mit App" (app only) mark; Aldi Nord embeds them in its page. Aldi Süd, Kaufland, Netto and REWE answered 403 to a plain request. Open Prices (Open Food Facts, ODbL) has regular prices, not weekly offers.

- **The "rea" approach** (github.com/morluto/rea): study a feature of someone else's app, then build and test an own version. Its own rules exclude getting around authentication, bot protection or access controls. We follow that: kaufDA and marktguru inspire the features, not the data source.
- **Loyalty cards.**
  - A static barcode works at the till for PAYBACK (EDEKA, Netto, dm and others) and for existing Kaufland plastic cards.
  - Lidl Plus shows a static QR code that users copy with Catima. Coupons are activated in the Lidl app beforehand.
  - REWE Bonus, PENNY, the Netto app and Rossmann are app only or use changing codes; there the honest entry is "open the REWE app".
  - DeutschlandCard ended on 30.11.2026.
  - Which barcode type each card uses is not documented anywhere reliable.
- **Algorithm.** Once the set of stores is fixed, each item goes to its cheapest store in the set. With at most 8 candidate stores, all store sets and their round trips (Held–Karp) can be enumerated exactly in milliseconds: about 16k steps for the tours and about 61k for 60 items over all store sets (about 14k with at most 3 stores).
- **Store locations.** OpenStreetMap (Nominatim and Overpass) needs a request with attribution, and its public servers are not very reliable. A straight-line distance × 1.3 is good enough to rank 2–4 stops in a town.

## Decision (proposed)

Phase 1 works fully offline and is useful without any offers data. Offers come later, only from the retailers' own public pages and only when the user starts it.

1. **Not done:**
   - private APIs of aggregators (kaufDA, marktguru) or of retailer apps (REWE, Lidl Plus, EDEKA);
   - logging into loyalty accounts to read coupons;
   - any server of ours that collects offers;
   - product images from flyers.
2. **Stores, prices and tips in one note** in the vault (setting "Stores note", default `Läden.md` / `Stores.md` next to the shopping list):
   - one `## <Store>` section per store, with the lines `- Ort: <map link or coordinates>` and `- Reihenfolge: <categories in aisle order>`;
   - a small table `| Artikel | Marke | Preis | Menge | Stand |` as the price book;
   - free `- Tipp: …` lines, for example "Lidl Plus: activate the fruit coupon".

   The note is readable and editable by hand and syncs like the shopping list. The plugin writes only the lines it owns there; architecture.md lists them. The existing "Stores" setting (words per store) moves into this note and keeps working.

3. **Categories (#233):** a view-only grouping on the shopping page, default order of a German supermarket, per store the order from the note.
4. **Planner (`src/shopPlan.ts`, pure):** exact enumeration as above, with:
   - cost per km (default 0.30 €), cost per extra store (default 2 €, the first store is free), at most 3 stores, detour factor 1.3;
   - plans are ranked by their total; an item that no chosen store has costs its cheapest known price elsewhere (it is bought later), and the plan names it as missing;
   - a store without a known position counts the average distance of the known stores, and the plan says that the route is an estimate;
   - brand "any" or "same";
   - optionally without app-only offers.

   It shows the best plan for 1, 2 and 3 stores and what an extra stop saves. Locations come from a pasted map link (coordinates are read from the link, no request). Store search via OpenStreetMap follows only in phase 2, with attribution.

5. **Loyalty cards:** a card list in the view. A card shows full-screen with a white background as EAN-13, EAN-8, Code 128 or QR code. QR needs a small MIT dependency (qrcode-generator, about 20 KB), which is the one new runtime dependency of this ADR. The others are encoded by own code. For app-only programs the card shows "open the … app" with the number, if any.
   - Card numbers are personal data but no passwords. Proposed default: **in Obsidian's secret storage, per device** (not in the vault, not in Git). Cards are entered once on the phone, where they are needed.
   - Alternative for the owner: a note, so they sync to every device.
6. **Offers (phase 3):** the button "Load offers" per chain makes one request to the chain's own public offer page (Penny first, then Aldi Nord). Each chain is parsed behind an `OfferSource` interface, keeping name, price, unit price, validity and the app-only mark, with a link to the page and no images. Offers are kept on the device until they expire. A chain that refuses the request is shown as "not available", never worked around.
   - App-only and coupon offers appear as tips ("only with the Lidl Plus app").
   - Second way for every chain: "Flyer to my AI": a screenshot or page of a flyer goes to the user's own AI, and the result goes into the price book with its validity.
   - Every new address is listed in the README before it ships.

## Consequences

- Phase 1 needs no network and no account: categories, the stores note with prices and tips, the planner and loyalty cards.
- Offers arrive only for chains that publish them openly. kaufDA-like coverage of all chains is not reached on purpose, for legal reasons.
- The pure parts (planner, barcodes, categories, offer parsers) port to the app (#16). A web app cannot fetch the retailers' pages from the browser (CORS); there only manual prices and the flyer-to-AI way remain.
- Card numbers in secret storage do not sync. A card added on the PC is not on the phone (unless the owner picks the note alternative).
- The coordinates of stores and the price book are personal data in the vault (like the shopping list).

## Open for the decision

- Card numbers: secret storage per device (proposed) or a synced note?
- One note "Läden" for stores, prices and tips (proposed), or a separate note for the price book?
- Defaults for the planner: 0.30 €/km, 2 € per extra store, at most 3 stores?
- Penny first for the offers? Which chains does the owner use most?
- The new dependency qrcode-generator for Lidl Plus QR codes?
