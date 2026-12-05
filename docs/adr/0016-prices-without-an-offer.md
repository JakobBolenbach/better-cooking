# 0016: Prices without an offer

- Status: Accepted
- Date: 2026-12-06 (owner decisions of 05.12.2026 and 06.12.2026)
- Decided by: Jakob Bolenbach (owner decisions of 05.12.2026, issue #412, and of 06.12.2026 on the open point of #412); the choices of the Engineer are listed in their own section and stand only until the owner confirms or changes them

## Context

The shopping plan of ADR 0012 prices an item only when a chain of the plan has a usable price for it (an offer or a fetched or hand-written regular price). An item without one is "missing". The plan counts it in the ranking with its cheapest known price elsewhere, a reference price ("Richtpreis", D9) or a flat 2 EUR (`UNKNOWN_MISSING_PRICE` in `src/shopPlanBuild.ts`), and never in the total. Two things follow. A plan for a list of 30 items can show a total for 12 of them, and the 2 EUR for an unknown item is an invented number that pulls the ranking. And the cost of an extra store (2 EUR) and of a kilometre (0.30 EUR) are defaults the owner never chose; they decide which plan wins without the user seeing it.

The owner decided on 05.12.2026 how prices without an offer enter the plan (issue #412) and on 06.12.2026 how the plan weighs extra stores and distance (the open point of #412). This ADR records both and amends ADR 0012 in the places listed at the end. It changes no code; the code follows in its own pull requests.

## Decision (owner, 05.12.2026)

1. **The estimated regular price comes from the Aldi near the user.** The Richtpreis is the regular price of the Aldi the user has near (Aldi Nord or Aldi Süd). It serves as an estimate for the chains that have no price of their own for the item, **always shown with its date** (the day it was seen).
2. **The total counts estimated prices, shown apart.** "Summe ca. 34,20 €, davon geschätzt 9,80 €". "Preise bekannt für n von m" counts **real prices only**.
3. **No factors, no cost of time.** No per-chain and no per-aisle factors for now. An own table of typical prices comes only after it was measured how much Aldi covers. The plan puts no price on the user's time.
4. **Fetch wider, with a new consent notice.** The plugin may also fetch from the other Aldi and for items that already have a price (to have a comparison). This needs a new consent notice before anything of it is fetched.
5. **An item without any price does not influence the choice of stores** and is listed apart ("ohne Preis"). **An offer without a comparison price saves nothing by itself** and does not pull a store into the plan. The flat 2 EUR of `UNKNOWN_MISSING_PRICE` goes.
6. **A brand named on the list line** ("Kerrygold Butter"): only prices of that brand count, there is no Aldi estimate, and the plan says "Markenpreis schwankt je Markt". A line without a brand takes the cheapest price.
7. **Stores the plugin does not support** can be added by the user, with flyers the user imports. This is a separate issue (#414) and not part of this ADR.
8. How the plan weighs extra stores and distance was open and is decided below.

## Decision (owner, 06.12.2026): no hidden cost, variants side by side

There is **no hidden default cost.** The cost per extra store and the cost per km are **0 by default** (today `DEFAULT_SHOP_SETTINGS` in `src/shopPrices.ts` has `perStoreCost` 2 and `perKm` 0.3). The user may still set both in the settings, under "More".

Instead, the plan shows **variants side by side**, so the user sees whether an extra store pays off, also when stores are next to each other:

- "1 Laden: 34,20 €"
- "2 Läden: 32,10 €, spart 2,10 €, 3,1 km mehr"
- "3 Läden: 31,50 €, spart 0,60 €, 6,8 km mehr"

Only variants that exist and differ are shown, up to the setting "maximum number of stores". The kilometres are shown apart and are **not priced in**. The user taps the variant he wants, and the plan page shows that variant.

## How the plan works now

These are the consequences of the decisions above that are needed to build them; the points that go beyond the owner's words are listed under "Choices by the Engineer".

- **Prices.** Per item the plan uses, in this order: a real price of a chain of the variant (offer or regular, one pool, unchanged), else the estimate of decision 1, else the item is "ohne Preis". A real price always wins over the estimate; the estimate never takes the place of a chain's own price (D9 stays).
- **Estimates in the total.** An item that no store of the variant prices but that has an estimate is bought "anywhere": it is listed in its own block with the estimate and its date, counted in the total and named in "davon geschätzt". Its estimate is the same in every variant, so it does not influence which stores are chosen. Estimates by piece weights, densities and substitutes (ADR 0012 D10, addendum 03.12.2026) are estimated prices in the same sense and are summed in "davon geschätzt" too.
- **Coverage still ranks first.** Within a variant, plans rank by the number of items that have a real price somewhere but not in the variant (fewer is better), then by total, then by fewer stores. Items "ohne Preis" are not counted anywhere, and the 2 EUR for an unknown missing item is gone.
- **Offers need a comparison.** The saving of an offer is its price against the comparison price of the item: the cheapest real regular price of any chain, else the estimate. An item that has only offer prices and no comparison price is "ohne Preis"; its offers are shown as a note and no store is chosen for them.
- **Brand.** On a line with a brand only rows of that brand are used; there is no estimate for it (an Aldi price says nothing about a brand's price); without a usable row of that brand the line is "ohne Preis" with the note "Markenpreis schwankt je Markt". Without a brand the cheapest usable price counts.
- **Variants.** Variant _k_ is the best plan with at most _k_ stores by the ranking above, for _k_ from 1 to the maximum. A variant is shown when it differs from the one before in its stores or its total. "spart" is the total of the previous shown variant minus its own; "km mehr" is its route length minus the previous one's (D7, D8). With costs set in the settings they are part of every total, as before. Without a route (stores with no coordinates) no kilometres are shown.

## Choices by the Engineer (pending the owner's confirmation)

Engineer decision, to be confirmed by the owner:

1. **Which variant is selected first:** the one with the cheapest total, a tie to the one with fewer stores. When the user taps a variant, the number of its stores is **remembered on the device** (`localStore`, like other per-device choices; not in the synced `data.json`) and selected the next time if that variant exists; otherwise the cheapest again.
2. **The old defaults are set to 0 once.** A device whose saved cost per extra store is exactly 2 and a saved cost per km is exactly 0.3 gets 0 for that value, once (a flag stored with the settings, so a later own choice is kept). Other saved values stay. A user who had typed exactly 2 or 0.3 on purpose cannot be told from one who kept the default and loses that value once; he can set it again. A value never saved simply reads the new default 0.
3. **"Aldi near the user"** (decision 1) is the Aldi chain with a used stop nearest to the home place; with no stop of either, the region rule of D5; with neither, Aldi Nord as today.
4. **The two readings of decision 5:** an item whose only prices are offers without a comparison price is "ohne Preis" (as above), and an item with a real price somewhere outside the variant is still counted for coverage (it is not "ohne Preis").
5. **"km mehr" is relative to the previous shown variant**, like "spart". Not relative to one store.
6. **Fetching wider (decision 4):** the other Aldi is asked only for list items that nothing else prices; items that already have a price are asked only when they have offers but no regular price (the comparison). The budgets of D9 (2 MB a day automatically, 6 MB per run) apply and no new budget is added until measured. The new consent notice has its own version (`NOTICE_VERSION`) and its own box, unticked, like the reference prices; the README "Network use, accounts and privacy" and the notice name the hosts and what is sent before the code ships.
7. **A brand is recognised** on a list line by a brand name that appears in a fetched product row of the same ingredient (the brand field of the row), not by a built-in brand list. Where this fails the line is read as without a brand.
8. **The setting "brand: any or same"** has no effect on a line that names a brand (the line decides) and stays for lines without one, as today.
9. **The detour hint** of ADR 0012 compares an extra store with its cost; with the cost 0 by default it only shows for users who set a cost, and the variants answer the question for everyone else.

## Amends ADR 0012

Each place is marked in ADR 0012 in its style ("superseded 06.12.2026 by ADR 0016"); nothing is deleted.

1. **Principle 3** (one price pool): the pool stays; an estimated price is outside it and is shown and summed apart.
2. **"Planner"** (Stage 1): "they add nothing to the total", the tie-break with the cheapest known price of a missing item "(2 EUR if unknown)", the detour hint with "2 EUR", and "the view shows what an extra store saves" (the variants do).
3. **"Settings, all adjustable"** and **"Engineer choices"**: the default 2 EUR per extra store and 0.30 EUR per km, and "the cost per store makes fewer stores win": 0 by default.
4. **"Stage 1 changes"**: the default 0.30 EUR per km under "More" and the default 2 EUR per extra store.
5. **"One pool, one supersede rule"** ("Amounts and prices"): the plan "ranks by known prices": an offer without a comparison price does not pull a store.
6. **D7** (route): "it names the saving of one more store" is shown by the variants.
7. **D8** (planner per chain): coverage-first ranking with an unknown item counted, the detour hint, and "travel is the tour length times the cost per km (default 0.30 EUR) plus the per-extra-store cost (default 2 EUR)".
8. **D9** (reference prices): a reference price counts as "missing" for coverage, ranking and tie-break and is shown "next to" the total; the source "Aldi Nord regular catalog" and Globus and Fristo as sources; Aldi Nord asked also without a store of it. Now: the Aldi near the user, the estimate in the total, "ohne Preis" for the rest. The setting "Richtpreise holen" and the per-device consent of D9 stay.
9. **Amendment 02.12.2026, "Superseded sentences" item 26** and **addendum 03.12.2026 (substitute products), point 3**: "the item stays missing" for an estimated price.
10. **Consequences of the 02.12.2026 amendment**: "Reference prices fetch from Aldi Nord for users who have no store of it".
11. `UNKNOWN_MISSING_PRICE` in `src/shopPlanBuild.ts` goes in the code PR.

## Consequences

- **Code, in separate pull requests, each with a test that fails before:** estimates and "ohne Preis" in `src/shopPlanBuild.ts` and its tests; defaults 0 and the one-time migration in `src/shopPrices.ts` and `src/settings.ts`; the variants in the planner and the plan page (an own component file, `src/ui/App.tsx` stays state and layout); the wider fetch with the new notice version; the brand rule. `docs/architecture.md`, the README list, the user guide and the CHANGELOG ("Changed") follow in those pull requests; this ADR changes none of them because no behaviour changes yet.
- **Network.** The wider fetch (decision 4) adds requests to a chain host for a user who has not chosen that chain. They start only as ADR 0012 allows (the tap on "Plan" after the notice, or the confirmed automatic fetch), only after the new notice, and are named in the README before the code ships.
- **Honesty of the total.** The total now contains estimates, but never without saying how much and from when. Real prices are counted apart in "Preise bekannt für n von m".
- **A user sees the answer instead of a hidden rule.** Whether a second or third store pays off is on the page, with the kilometres, and the user decides. Users who liked the old default of 2 EUR per store lose it once (Engineer choice 2) and can set it again.
- **Open for later:** an own table of typical prices (decision 3) after measuring how much Aldi covers; stores the plugin does not support (#414).
