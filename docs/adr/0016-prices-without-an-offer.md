# 0016: Prices without an offer

- Status: Accepted
- Date: 2026-12-06 (owner decisions of 05.12.2026 and 06.12.2026)
- Decided by: Jakob Bolenbach (owner decisions of 05.12.2026, issue #412, and of 06.12.2026 on the open point of #412); the choices of the Engineer are listed in their own section and stand only until the owner confirms or changes them

## Context

The shopping plan of ADR 0012 prices an item only when a chain of the plan has a usable price for it (an offer or a fetched or hand-written regular price). An item without one is "missing". The plan counts it in the ranking with its cheapest known price elsewhere, a reference price ("Richtpreis", D9) or a flat 2 EUR (`UNKNOWN_MISSING_PRICE` in `src/shopPlanBuild.ts`), and never in the total. Two things follow. A plan for a list of 30 items can show a total for 12 of them, and the 2 EUR for an unknown item is an invented number that pulls the ranking. And the cost of an extra store (2 EUR) and of a kilometre (0.30 EUR) are defaults the owner never chose; they decide which plan wins without the user seeing it.

The owner answered the questions A0 to A10 of 05.12.2026 (issue #412) and decided on 06.12.2026 how the plan weighs extra stores and distance (F8, the open point of #412). This ADR records both, with the question numbers, and amends ADR 0012 in the places listed at the end. It changes no code; the code follows in its own pull requests.

## Decision (owner, 05.12.2026)

Each point carries the number of the question it answers.

- **A0, only Aldi Nord near the user:** solved by A3. The source is the Aldi near the user, so a user near Aldi Nord gets Aldi Nord's regular prices. Nothing more to decide.
- **A1, own ADR or addendum:** a question of form that the owner left to the Engineer. It is this own ADR, because the meaning of the total and of "missing" changes.
- **A2, estimated prices in the total:** the total counts estimated prices and shows them apart: "Summe ca. 34,20 €, davon geschätzt 9,80 €". "Preise bekannt für n von m" counts **real prices only**. An estimated price is **always shown with its date** (the day it was seen) and serves for the chains that have no price of their own for the item.
- **A3, the source:** "the Aldi near the user", Aldi Nord or Aldi Süd, is the **first** source of the estimate (the owner: "von mir aus der Aldi des Users Nähe"). Which sources follow it, if any, is Engineer choice 3.
- **A4, factors:** no factors per chain and none per product category ("Warengruppe") for now ("erstmal egal").
- **A5, own table of typical prices:** only after it was measured how much Aldi covers.
- **A6, cost of time:** the plan puts no price on the user's time.
- **A7, stores without data:** the owner wants the data of such stores (REWE, Netto, EDEKA) to be fetchable; the user is responsible for it himself, as with the portals that work this way ("sonst würde es ja auch keine Lösungen geben wie kaufDA"). Stores the plugin does not offer at all can be added by the user, and the user can import his own flyers for them. The last two parts are a separate issue (#414). This ADR decides nothing else about them: EDEKA is regulated by the addendum "Amended 05.12.2026: EDEKA offers" of ADR 0012, REWE by its own ADR (0018), Netto has none yet.
- **A8, fetch wider:** the plugin may also fetch from the other Aldi and for items that already have a price (to have a comparison). This needs a new consent notice before anything of it is fetched (details: Engineer choice 8).
- **A9, an item without a price:** an item without any price does not influence the choice of stores and is listed apart ("ohne Preis"). An offer without a comparison price saves nothing by itself: **alone it does not pull a store into the plan; if the store is in the plan anyway, the item is bought there.** The flat 2 EUR of `UNKNOWN_MISSING_PRICE` goes. With A8 the case becomes rare.
- **A10, brands:** a brand named on the list line ("Kerrygold Butter"): only prices of that brand count, so no cheaper product of another brand enters the plan. The line gets **no estimate** (an Aldi price says nothing about a brand's price) and **always carries the note "Markenpreis schwankt je Markt"**. A line without a brand takes the cheapest price.

## Decision (owner, 06.12.2026): no hidden cost, variants side by side (F8)

There is **no hidden default cost.** The cost per extra store and the cost per km are **0 by default** (today `DEFAULT_SHOP_SETTINGS` in `src/shopPrices.ts` has `perStoreCost` 2 and `perKm` 0.3). The user may still set both in the settings, under "More".

Instead, the plan shows **variants side by side**, so the user sees whether an extra store pays off, also when stores are next to each other:

- "1 Laden: 34,20 €"
- "2 Läden: 32,10 €, spart 2,10 €, 3,1 km mehr"
- "3 Läden: 31,50 €, spart 0,60 €, 6,8 km mehr"

Only variants that exist and differ are shown, up to the setting "maximum number of stores". The kilometres are shown apart and are **not priced in**. The user taps the variant he wants, and the plan page shows that variant.

## Choices by the Engineer (pending the owner's confirmation)

The owner's decisions above leave the following open. Each choice is marked **Engineer decision, to be confirmed by the owner**; until then it stands.

1. **Which variant is selected first.** The one with the cheapest total, a tie to the one with fewer stores. When the user taps a variant, the number of its stores is **remembered on the device** (`localStore`, like other per-device choices; not in the synced `data.json`) and selected the next time if that variant exists; otherwise the cheapest again.
2. **The old defaults are set to 0 once, each value on its own.** The saved cost per extra store, if exactly 2, becomes 0; the saved cost per km, if exactly 0.3, becomes 0; one does not depend on the other. It happens once per **vault** (both values and the flag are in the synced `data.json`; a flag stored with the settings, so a later own choice is kept). Other saved values stay. A value never saved reads the new default 0. A user who typed exactly 2 or 0.3 on purpose cannot be told from one who kept the default and loses that value once; he can set it again. **Why this differs from D9** (ADR 0012, "a saved `false` stays `false`", because the plugin saves the whole settings object and an old default cannot be told from a deliberate choice): there a wrong guess would switch on a request to a third party, so the safe side is Off. Here the owner has just rejected the old value as a hidden cost, so a saved 2 or 0.3 is far more likely the old default than a wish, and a wrong guess costs one number to type again while keeping the guess would keep the hidden cost.
3. **Sources of the estimate (A3).** The Aldi near the user is the first source: the Aldi chain with a used stop nearest to the home place; with no stop of either, the region rule of D5; with neither, Aldi Nord as today. Behind it, only for an item the first source has no row for: the other Aldi (A8), then the sources D9 names besides Aldi (Globus regular prices if fetched, Fristo's permanent prices for drinks), so that drinks and Globus prices keep giving an estimate and fewer items end as "ohne Preis". Every estimate names its source and date.
4. **How an offer without a comparison price counts (A9).** In a store of the variant its offer price is a real price: it is in the total, marked as an offer with no saving claimed. It does **not** take part in choosing the stores (not in the coverage and not in the saving it would bring), so it alone never pulls a store in. If no store of the variant has the offer, the item is "ohne Preis" with a note that the offer exists elsewhere.
5. **The comparison price.** The saving of an offer is its price against the comparison price of the item: the cheapest real regular price of any chain, else the estimate of A2 and A3. Without either, decision 4 applies.
6. **Coverage still ranks first, and what counts in a variant.** Within a variant (k stores at most) plans rank, as in ADR 0012, by the number of items with a real price in the variant (more is better), then by total, then by fewer stores. An item with no real price in the variant but an estimate is bought "anywhere": it has its own block with the estimate and its date, is counted in the total and named in "davon geschätzt", and does not influence the choice of stores (its estimate is the same in every variant). An item with a real price only outside the variant and no estimate is listed as "Preis nur in anderem Laden" with that store and price, not in the total. "Ohne Preis" is only an item with no price in any store and no estimate. Counted items (real or estimated) never fall as k grows. So that **"spart" is never negative or misleading**, it is shown only between variants with the same number of counted items; when a variant counts more items, its line says "n Artikel mehr in der Summe" instead of "spart". The owner's own list has no such case; this is the safe reading of "spart", and the alternative (rank by total first) is open for the owner.
7. **"km mehr" is relative to the previous shown variant**, like "spart", not relative to one store. A variant is shown when it differs from the one before in its stores or its total. With costs set in the settings they are part of every total, as before. Without a route (stores with no coordinates) no kilometres are shown.
8. **Fetching wider (A8).** The other Aldi is asked only for list items nothing else prices; items that already have a price are asked only when they have offers but no regular price (the comparison). **Budget.** D9's 2 MB a day automatically is too small for this: the measurements of addendum 03.12.2026, point 3, are 0.84 MB for the Aldi Süd sitemap and about 0.85 MB per product page, so 2 MB is about one page a day shared with the estimate itself. The wider fetch therefore gets the budget of a chain's regular part, 4 MB a day automatically and 12 MB per run of the button (initial values, both a target as in ADR 0012). **Consent.** The notice names the hosts and what is sent (the paths of product pages, which show which items are on the list, and the IP address), and gets a **new box, unticked**, with its own answer on the device like the reference prices. `NOTICE_VERSION` (the one constant of the first-run notice, `src/fetchDevice.ts`) is raised, which asks **every** device again once, as in ADR 0012 addendum 03.12.2026, point 9. The tick of D9 covers `www.aldi-nord.de` only: a **change of the source to `www.aldi-sued.de`** for a user with no Aldi Süd stop, or any other new host, needs the new box too, and nothing is requested from it before. The README list "Network use, accounts and privacy" and the notice name both hosts before the code ships.
9. **A brand is recognised** on a list line by a brand name that appears in a fetched product row of the same ingredient (the brand field of the row), not by a built-in brand list. Where this fails the line is read as without a brand. The setting "brand: any or same" has no effect on a line that names a brand (the line decides) and stays for lines without one, as today.
10. **Estimates of ADR 0012 stay store prices.** Prices from piece weights, densities and substitute products (D10, addendum 03.12.2026) belong to a store's own price, so they keep counting for coverage, ranking and tie-break as now (the confirmed point 3 of the addendum stays). They are only **also named in "davon geschätzt"**, because they are estimates. Only the reference prices change their meaning (A2).
11. **The detour hint** of ADR 0012 compares an extra store with its cost; with the cost 0 by default it only shows for users who set a cost, and the variants answer the question for everyone else.
12. **The plan search checks sets of up to `maxStores` stops**, not `maxStores + 1` as D7 says: the line "the saving of one more store" is gone, the variants replace it, and one stop fewer is 5! to 4! orders at the top end, which saves work.

## Amends ADR 0012

Each place is marked in ADR 0012 in its style ("superseded 06.12.2026 by ADR 0016"); nothing is deleted. Where the new rule rests on an Engineer choice above, the mark says so.

1. **Principle 3** (one price pool): the pool stays; an estimated price is outside it and is shown and summed apart.
2. **"Planner"** (Stage 1): "they add nothing to the total", the tie-break with the cheapest known price of a missing item "(2 EUR if unknown)", the detour hint with "2 EUR", and "the result also says what one more store saves" (the variants do).
3. **"Settings, all adjustable"** and **"Engineer choices"**: the default 2 EUR per extra store and 0.30 EUR per km, and "the cost per store makes fewer stores win": 0 by default.
4. **"Stage 1 changes"**: the default 0.30 EUR per km under "More" and the default 2 EUR per extra store.
5. **"One pool, one supersede rule"** ("Amounts and prices"): the plan "ranks by known prices": an offer without a comparison price does not pull a store.
6. **D7** (route): "it names the saving of one more store" is shown by the variants; the search shrinks to `maxStores`.
7. **D8** (planner per chain): coverage-first ranking with an unknown item counted, the detour hint, "travel is the tour length times the cost per km (default 0.30 EUR) plus the per-extra-store cost (default 2 EUR)", and, in the candidate rule, "its regular prices then serve only as reference prices (D9)" for a chain that is dropped.
8. **D9** (reference prices): a reference price counts as "missing" for coverage, ranking and tie-break and is shown "next to" the total; the sources and their order (the source is now the Aldi near the user first, Engineer choice 3); Aldi Nord asked also without a store of it; the budget and the consent notice, which names `www.aldi-nord.de` and offers the menu entry "Allow reference prices from Aldi Nord"; the row `www.aldi-nord.de` (reference prices, D9) of the table of hosts; and the list of Engineer choices that still names D9 as open (it goes up in this ADR). The setting "Richtpreise holen" and the per-device consent of D9 stay; they are widened by Engineer choice 8.
9. **Amendment 02.12.2026, "Superseded sentences" item 26** and **addendum 03.12.2026 (substitute products), point 3**: "the item stays missing" for a reference price. Point 2 of the same addendum names the order of the reference chains; it follows Engineer choice 3. Substitute prices stay store prices (Engineer choice 10).
10. **Consequences of the 02.12.2026 amendment**: "Reference prices fetch from Aldi Nord for users who have no store of it".
11. `UNKNOWN_MISSING_PRICE` in `src/shopPlanBuild.ts` goes in the code PR.

## Consequences

- **Code, in separate pull requests, each with a test that fails before:** estimates and "ohne Preis" in `src/shopPlanBuild.ts` and its tests; defaults 0 and the one-time migration in `src/shopPrices.ts` and `src/settings.ts`; the variants in the planner and the plan page (an own component file, `src/ui/App.tsx` stays state and layout); the wider fetch with the new notice version; the brand rule. `docs/architecture.md`, the README list, the user guide and the CHANGELOG ("Changed") follow in those pull requests; this ADR changes none of them because no behaviour changes yet.
- **Network.** The wider fetch (A8) adds requests to a chain host for a user who has not chosen that chain. They start only as ADR 0012 allows (the tap on "Plan" after the notice, or the confirmed automatic fetch), only after the new notice, and are named in the README before the code ships.
- **Honesty of the total.** The total now contains estimates, but never without saying how much and from when. Real prices are counted apart in "Preise bekannt für n von m".
- **A user sees the answer instead of a hidden rule.** Whether a second or third store pays off is on the page, with the kilometres, and the user decides. Users who liked the old default of 2 EUR per store lose it once (Engineer choice 2) and can set it again.
- **Open for later:** an own table of typical prices (A5) after measuring how much Aldi covers; stores the plugin does not support and own flyers (#414).

## Questions for the owner

The Engineer choices 1 to 12 need a yes or a change. Those with the most weight: 6 (coverage first, and "spart" only between variants with the same number of counted items), 3 (Globus and Fristo stay behind Aldi as sources), 8 (the budget of 4 MB and 12 MB, and the new notice that asks every device again) and 2 (the reset of a saved 2 and 0.3).
