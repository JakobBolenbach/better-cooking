# 0018: REWE prices from the stationary product search

- Status: Accepted
- Date: 2026-12-06
- Decided by: Jakob Bolenbach (owner decision 06.12.2026, issue #418); the choices of the Engineer are listed in their own section and stand only until the owner confirms or changes them

## Context

[ADR 0012](0012-shopping-stores-prices-offers-cards.md) left REWE out: its offer and shop pages answer a plain request with a Cloudflare challenge ("REWE and Rossmann (challenge pages)", "never circumvented"), and its app interface is off limits ("private APIs of ... retailer apps (REWE ...)"). The same ADR keeps dm out because its prices come "only through internal services, which stay out". EDEKA was added on 05.12.2026 by an owner decision ("Amended 05.12.2026: EDEKA offers").

The research of 05.12.2026 found that REWE's own web app calls two JSON services that answered an honest plain GET with HTTP 200 and no challenge, and that a third path, the shop's product search, is closed by `robots.txt`:

| Path (host `www.rewe.de`)                                                          | What it gives                                                                                                                                                                                                                             | `robots.txt` (archived 03.05.2026)                                 | Use                   |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------- |
| `/shop/api/marketselection/zipcodes/<postcode>/services/pickup`                    | the pickup markets around a postcode (20 in the sample, about 7 KB): market id (`wwIdent`), name, company, address, position, distance                                                                                                    | not disallowed                                                     | **market pick**       |
| `/api/stationary-product-search/products?query=<item>&wwIdent=<market id>`         | the shelf range of one market: REWE article number (no GTIN), title, `pricing.current` and `pricing.regular` in cents, `refund` (deposit), base price, commodity group, `availableInOnlineShop`; 12 results and about 4 KB for the sample | not disallowed                                                     | **prices**            |
| `/shop/api/products?search=<item>&market=...&serviceTypes=PICKUP&objectsPerPage=…` | the online shop range with the online price (the terms of the pickup service allow it to differ from the shelf price, "nach oben und nach unten", clause 5.2)                                                                             | **disallowed** (`/*?search=`, `/*&objectsPerPage=`, `/*&sorting=`) | **never**             |
| `/angebote/`, `/shop/` pages                                                       | offers and shop pages                                                                                                                                                                                                                     | `/angebote/` not disallowed                                        | **never** (challenge) |

Sources: research file `sources2_verified.md` of 05.12.2026 (archived `robots.txt` of 03.05.2026, the terms of the pickup and delivery service in archived copies of 05.06.2026 and 23.10.2026, the saved answers of the three requests). The current `robots.txt` was not read again; only the archived copy is verified. Facts the research could not settle stay marked open below.

### Honest record of a mistake

During the research on **05.12.2026** one test request (number 7 of the research, `/shop/api/products?search=milch&market=...&serviceTypes=PICKUP&objectsPerPage=10&page=1`) reached the shop product search path that `robots.txt` disallows. It was a mistake: the file had not been read before that request. It answered 200 and was not repeated; no further request went to that path, and the plugin never uses it. This ADR names it so that the decision rests on what really happened.

### What REWE's terms say, and what could not be read

- The terms of the pickup service (state 01.01.2025) and of the delivery service (state 13.10.2023), read in archived copies, contain **no clause on bots, crawlers, automated reading or scraping**. Clause 5.2 of the pickup terms says prices named on rewe.de may differ from the prices valid at pickup in the chosen market, up and down.
- The page "Nutzungsbedingungen" (https://www.rewe.de/service/nutzungsbedingungen/) was **not read**. The archived copy of 24.11.2026 holds only the navigation. One plain GET with `curl` on 06.12.2026 (23:35 GMT on 05.12.2026) answered **403 with the header `cf-mitigated: challenge`**, a Cloudflare challenge page of 251 292 bytes. The rule of this decision applies to it as to any request: stop, no second try, no other client, no cookies. So **no clause can be quoted**, and whether the terms forbid automated reading is unknown (open point 1).
- REWE has not been asked and has given **no consent** and no interface for this. A request to REWE stays possible and would make the first open point obsolete.

## Decision (owner, 06.12.2026)

The owner answered "Ja" to the recommendation: **REWE is built.**

1. **The user picks his REWE market** through REWE's market selection (`GET https://www.rewe.de/shop/api/marketselection/zipcodes/<postcode>/services/pickup`, the postcode typed by the user). The chosen market becomes a stop of the Stores note with the chain and the market id, as for EDEKA.
2. **Prices come from the stationary product search.** On the user's tap, under the "When" rules of ADR 0012 (below), the plugin asks `GET https://www.rewe.de/api/stationary-product-search/products?query=<item>&wwIdent=<market id>` **once per item of the shopping list** and reads the current and the regular price.
3. **Never:** the shop product search (`/shop/api/products?search=...`, `robots.txt` disallows it), the offer and shop pages (behind Cloudflare), cookies, browser imitation, the app interface. **At any 403, 429 or challenge the chain stops** (see "Errors"). The plugin uses Obsidian's normal request (`requestUrl`) with Obsidian's own User-Agent and no other header.
4. **The user is told and decides** (see "The user is told"): the same own-responsibility sentence as for EDEKA, when REWE is switched on.

### The "internal services" passage of ADR 0012 is amended for REWE

ADR 0012 keeps dm out because "prices only through internal services, which stay out" (the dm line of the owner input of 02.12.2026, and "dm (no offers; prices only through internal APIs)" in the Engineer decisions). For REWE this decision **goes the other way, for two named paths only**, and the reason is a rule, not a taste:

- What stays out is an interface the retailer does **not** put in front of a browser: app interfaces, certificates taken from an app, keys, logins, cookie sessions, browser imitation. That is unchanged and is why the REWE app interface (`rewerse` and similar), EDEKA's app gateway and Lidl Plus stay out.
- What may be used is a service of the retailer's **own website** that answers an honest plain GET from any client with a documented-by-use JSON answer, is not closed by `robots.txt`, and needs no cookie, key or challenge: Penny's `/.rest/offers` and `/.rest/market` already work this way (ADR 0012), and REWE's market selection and stationary search answered the same way in the test.
- dm stays out: nothing in this ADR examines dm's services, and no owner decision allows them. ADR 0012's dm sentence therefore stands for dm and is marked as amended for REWE only.

The places in ADR 0012 that carry REWE's exclusion get a mark ("amended 06.12.2026 for REWE by ADR 0018") and no text is deleted: the dm sentence (~line 306), "Not built: REWE ..." (~line 174), "REWE, Netto and Rossmann are blocked by bot protection" (~line 305), "EDEKA, REWE, Netto, dm and Rossmann are not searched" (~line 376) and the closing "Not built" bullet (~line 606). The line "private APIs of ... retailer apps (REWE ...)" (~line 42) is **not** amended: the stationary search is no app interface.

### The "When" rules (ADR 0012, unchanged)

A fetch of REWE prices starts only from the user's tap on "Plan" after the first-run notice was confirmed and its box left ticked, or when the user switched the automatic fetch on later (ADR 0012 "When"):

- at most **one try per chain and day**, only when something is due (an item has no fresh REWE price and no remembered miss), the day counts whatever the result;
- **never at start-up, on a timer or in the background**; nothing is sent while the device is offline; after `blocked` or `changed` no automatic fetch for 7 days, only the button;
- the market search runs only on a tap on "REWE-Märkte suchen" (one request per tap).

### The user is told and decides

- Where the user picks a REWE market, one sentence stands above the field, the button and the list: "REWEs Nutzungsbedingungen konnten nicht geprüft werden, REWE hat nicht zugestimmt. Wenn du REWE hier einschaltest, fragst du die Produktsuche deines Marktes auf eigene Verantwortung ab." (English: "REWE's terms of use could not be checked and REWE has not agreed. If you switch REWE on here, you query the product search of your market on your own responsibility.") The first-run notice has a sentence of its own when a REWE stop is in use, with "Mit Bestätigen" instead of "Wenn du REWE hier einschaltest".
- **This is not the EDEKA sentence word for word.** EDEKA's says that its terms forbid automatic reading, which is a fact quoted from EDEKA's terms. For REWE no clause was read, so the sentence must not claim one. Whether a REWE clause exists is open point 1; if the owner reads the page and finds one, the sentence and this ADR quote it with its date.
- **No chain is switched on by itself.** REWE is a chain only when the user picked a market; the radius search never reads REWE. The notice has a new version (the host list grows), so a device that confirmed an older notice is asked again and no automatic fetch runs for it until it confirmed.
- A user who does not want it picks no REWE market, or removes the stop or sets its use to `no`; nothing of REWE is asked then.

### What is fetched, and how much

| Request                                                                                    | When                                                                                | What is sent                                                          |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `GET https://www.rewe.de/shop/api/marketselection/zipcodes/<postcode>/services/pickup`     | the user taps "REWE-Märkte suchen" (one request per tap)                            | the typed postcode; the IP address; no cookie                         |
| `GET https://www.rewe.de/api/stationary-product-search/products?query=<item>&wwIdent=<id>` | a price fetch the user started under "When", once per due item of the shopping list | **the market id and the name of the item**; the IP address; no cookie |

- **Request budget.** One request per due item. **At most 60 items per run** (Engineer decision, below; the number of ADR 0012's "at most 60 product pages per run and chain"). The sample answer was about 4 KB for 12 results, so a run of 60 items reads about 250 KB, far below the 4 MB of the automatic fetch and the 12 MB of the button (ADR 0012, initial values). The market search is about 7 KB. Items beyond the cap are fetched on the next day they are due; they are not dropped. Time: one request at a time for the host and half a second between requests (ADR 0012, "chains side by side"), so at least about 30 s for 60 items plus the answer times.
- **Size and time.** The size cap of 8 MB and the timeout of 30 s per request of ADR 0012 hold.
- **Privacy.** The **market id and the item names of the shopping list go to REWE** (and the postcode of the market search, and the device's address). That is more than the postcode of EDEKA's search: a whole list of what the user plans to cook reaches one retailer, item by item. The README list "Network use, accounts and privacy" says so in the implementing pull request, with the host `www.rewe.de` and nothing else (not `shop.rewe.de`, not `img.rewe-static.de`: the picture addresses of the answer are never fetched). The first-run notice names it.
- **Cookies and headers.** The answers set cookies (`rstp`, `mtc`, `_rdfa`, `MRefererUrl` and Cloudflare's `__cf_bm`, `_cfuvid`); the plugin sends none and stores none. The plugin sends no `Sec-Fetch-*` header and no referrer.

### Errors: a real block is never worked around

A refusal (401, 403, 429, 503, header `cf-mitigated`, a challenge or "access denied" page, or an HTML page where JSON is expected) is `blocked` for the chain: no rows, the chain is paused for 7 days for the automatic fetch, **the host is not asked again in that run**, and it is never retried with other headers, cookies, addresses or a browser. An answer that is not understood (JSON of another shape, no `products` array, too many results without a plausible price) is `changed`: nothing is written, the earlier prices stay. A market that answers 404 (the research noted this for small formats such as Nahkauf in a third-party project) is "search for the market again", as for other chains.

### What is stored

Facts only, as for every chain: per product the title, the price in euro, the regular price, the pack text (`grammage`), the base price when one is given, the deposit (`refund`, shown and not compared, as ADR 0012 says for deposits), the article number as the row's id, and the fetch day. **No images** (the `image` address is never read), no brand text beyond the title, no commodity group (only to drop non-food, as for other chains), no `availableInOnlineShop`, and no text of a page. Rows go into the prices note of the chain (ADR 0012, one note per chain), whose header names the market.

## Choices by the Engineer (pending the owner's confirmation)

The owner's decision names the two paths, the tap and the rules. These details go beyond it and need Jakob's yes (or a change):

1. **At most 60 items per run**, one request each (the first buy name of an item; the second buy name of ADR 0012 is not tried for REWE). Reason: the figure of ADR 0012's run limits; about 250 KB and about 30 s. The rest follows on the next due day.
2. **The own-responsibility sentence differs from EDEKA's** where it must (see "The user is told"): no claim about a clause that was not read.
3. **How the two prices are stored.** The regular price (`regular`) is stored as the chain's regular price of the product. When `current` is lower than `regular`, the plugin stores `current` as an offer row **valid only on the fetch day** (REWE gives no end day; the next fetch replaces it), so the plan does not carry an unknown end into the following week. What `regular` and `current` mean is unverified: in 12 of 12 sample results they were equal, and REWE may mean a market's own price or a promotion by `current`. The real test (below) looks at several items.
4. **Price of the shelf, not the online shop.** The stationary search is the shelf range of the chosen market. Clause 5.2 says online prices may differ from the shelf prices; the shelf prices are what the plan wants. Whether the shelf prices differ between markets is unverified (only one market was asked); the plan names the market it uses, as for other chains.
5. **The market search lists only pickup markets** (the path ends in `/services/pickup`). A market that does not offer pickup may not appear; the search says so in one line, as the EDEKA search does for results without an offer page.
6. **A real test before the merge of the implementation**, as done for EDEKA: two requests through Obsidian's `requestUrl` in real Obsidian (the e2e harness) with Obsidian's own User-Agent, one market search for the public sample postcode 10115 and one stationary search for an item in a market it listed, result recorded in the pull request. The research requests were sent by a plain client with another User-Agent and from one address; whether `requestUrl` gets a 200 from Cloudflare is unverified. If it does not, REWE stays unbuilt and is not worked around.
7. **A phone was not tested**; on mobile Obsidian sends its own User-Agent.

## Open points for the owner

1. **REWE's terms of use.** The page could not be read (challenge). The owner may read it in a browser and tell the clause, if any, or ask REWE (the imprint names an address; unverified here) for consent for the stationary search only.
2. **Current `robots.txt`.** Only the archived copy of 03.05.2026 is verified. The implementing pull request reads the live file once with a plain GET and stops if the stationary search or the market selection is disallowed now.
3. **Choice 3** (the two prices) and **choice 1** (the cap).

## Consequences

- **Network.** Two new requests, both only after a tap by the user: the market search and the stationary search per due item. `www.rewe.de` joins the host list of the README and of the first-run notice (`NOTICE_VERSION` gets a new value). The README list says that the market id and the item names go to REWE.
- **The line between internal services.** ADR 0012 now has a rule that separates an own web service of a retailer (usable under the conditions above) from an app interface (never). dm stays out until an owner decision says otherwise.
- **Chain list.** REWE moves from "Not built" to a chain with a market, as EDEKA did; Rossmann, Netto and Marktkauf stay "not available".
- **If REWE objects** or the terms turn out to forbid it, or a court or an authority says so, the chain is removed in the next release (Engineer choice, to be confirmed by the owner, as for EDEKA).
- **Implementation** is issue [#423](https://github.com/JakobBolenbach/better-cooking/issues/423): market pick like EDEKA's, `src/chains/rewe*.ts`, fixtures with invented values, the real `requestUrl` test, README entry, notice version, `docs/architecture.md` rows, CHANGELOG. This ADR changes no code.
- **Tests** use self-written answers that copy the structure (field names) of the two JSON services with invented markets, products and prices; no real answer is committed.

## Alternatives

- **The shop product search:** closed by `robots.txt` and its prices may differ from the shelf; refused.
- **The offers page or the shop pages:** behind a Cloudflare challenge; refused, never circumvented.
- **The app interface:** needs a certificate from the app; refused (ADR 0012).
- **Asking REWE first and building only with its consent:** the research recommended it; the owner decided to build and to ask later (open point 1).
- **Receipts and hand prices only (status quo):** works without REWE, but leaves the regular prices of a large chain empty.
