# 0020: The price comparison is experimental

- Status: Accepted
- Date: 2026-12-08
- Decided by: owner (Jakob Bolenbach), 08.12.2026, after the test of 1.3.0-beta.2 (issue #485)

## Context

On 08.12.2026 the owner tested 1.3.0-beta.2. The shopping plan with fetched prices is not usable for a normal user yet: too much text, too many taps, long waits, lists of unknown prices and chains that cannot be read. [ADR 0012](0012-shopping-stores-prices-offers-cards.md) and its amendments ([0014](0014-receipts-and-purchase-history.md), [0016](0016-prices-without-an-offer.md), [0018](0018-rewe-prices-from-stationary-search.md)) describe a feature that works as specified but is not something to hand to every user in 1.3.0.

## Decision

1.3.0 ships without the price comparison. Fetching prices, the page **Stores & prices** and the shopping plan with prices move behind a setting, **Experimental: price comparison and shopping plan** (`shopExperimental`), in the settings of the shopping list. It is **off by default**, also for a vault that used the plan in a beta; only a saved `true` is on.

With the setting off:

- the shopping list has no **Plan** and no **Stores & prices** button, the two pages cannot be reached, and a view that is on one of them (a saved or requested page) shows the shopping list;
- the settings that serve only the plan are not shown (stores per plan _(superseded 26.12.2026, #705)_, minimum saving, cost per store and per km, age of a price, automatic fetch, reference and app-only prices, the Stores note path); their saved values stay untouched;
- **no request** is made for prices, stores, places (Photon), Overpass or map tiles, and no automatic fetch runs. The guard is in the services, not only in the buttons;
- the receipt review has no box **Add regular prices to my price book**, and nothing is written into the price book;
- the purchase history keeps a visible way in (a button next to **Import a receipt** in the settings, the command, and, since the design pass of 09.12.2026 (#510), a chip **Purchase history** on the shopping list that is there with the switch off). Loyalty cards, the receipt import and the sorting of the list by category stay as they are.

"What is new" for 1.3.0 (which also carries the lines of 1.2.0, a version that was never released, #552) names only what a user sees with the setting off, plus one line about the setting.

## Consequences

- Without the setting the plugin sends none of the requests that ADR 0012, 0016 and 0018 allow; the README list "Network use, accounts and privacy" says so.
- With the setting on, everything is as in 1.3.0-beta.2: ADR 0012, 0016 and 0018 apply unchanged, including the first-run notices and the limits of the requests.
- Switching the setting off while a run is on cancels the price fetch, the radius search and the market search, and the request gate refuses every further request. A download that is already running (the Lidl flyer) can finish, because `requestUrl` cannot be aborted.
- The owner intends to rebuild the plan in 1.4 around four uses: the cheapest store, the offers of the week for my list, the list sorted by store, and spending through receipts. This ADR does not decide that design and promises nothing.
- Tests cover the default, the buttons, the service-level guard, the review box and the fallback of the view.
