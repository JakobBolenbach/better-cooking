# 0018: REWE prices from the stationary product search

- Status: Accepted
- Date: 2026-12-06
- Decided by: Jakob Bolenbach (owner decision 06.12.2026, issue #418); the choices of the Engineer are listed in their own section and stand only until the owner confirms or changes them

## Context

[ADR 0012](0012-shopping-stores-prices-offers-cards.md) left REWE out: its offer and shop pages answer a plain request with a Cloudflare challenge ("REWE and Rossmann (challenge pages)", "never circumvented"), and its app interface is off limits ("private APIs of ... retailer apps (REWE ...)"). The same ADR keeps dm out because its prices come "only through internal services, which stay out" (the dm sentence, ~line 306; the "Not built" line of the Sources in ~line 174 says "dm (no offers; prices only through internal APIs)"). EDEKA was added on 05.12.2026 by an owner decision ("Amended 05.12.2026: EDEKA offers").

The research of 05.12.2026 found two JSON paths of `www.rewe.de` that answered an honest plain GET with HTTP 200 and no challenge, and a third path, the shop's product search, is closed by `robots.txt`:

| Path (host `www.rewe.de`)                                                          | What it gives                                                                                                                                                                                                                             | `robots.txt` (archived 03.05.2026)                                 | Use                   |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------- |
| `/shop/api/marketselection/zipcodes/<postcode>/services/pickup`                    | the pickup markets around a postcode (20 in the sample, about 7 KB): market id (`wwIdent`), name, company, address, position, distance                                                                                                    | not disallowed                                                     | **market pick**       |
| `/api/stationary-product-search/products?query=<item>&wwIdent=<market id>`         | the shelf range of one market: REWE article number (no GTIN), title, `pricing.current` and `pricing.regular` in cents, `refund` (deposit), base price, commodity group, `availableInOnlineShop`; 12 results and about 4 KB for the sample | not disallowed                                                     | **prices**            |
| `/shop/api/products?search=<item>&market=...&serviceTypes=PICKUP&objectsPerPage=…` | the online shop range with the online price (the terms of the pickup service allow it to differ from the shelf price, "nach oben und nach unten", clause 5.2)                                                                             | **disallowed** (`/*?search=`, `/*&objectsPerPage=`, `/*&sorting=`) | **never**             |
| `/angebote/`, `/shop/` pages                                                       | offers and shop pages                                                                                                                                                                                                                     | `/angebote/` not disallowed                                        | **never** (challenge) |

Where the two usable paths come from is **unverified**: the research found them in third-party projects and by test, and did not establish that REWE's own web app calls them (the sources are marked [U] there). The same goes for any claim that they are "documented by use".

Sources: research file `sources2_verified.md` of 05.12.2026 (archived `robots.txt` of 03.05.2026, the terms of the pickup and delivery service in archived copies of 05.06.2026 and 23.10.2026, the saved answers of the three requests). The current `robots.txt` was not read again; only the archived copy is verified. Facts the research could not settle stay marked open below.

### Honest record of a mistake

During the research on **05.12.2026** one test request (number 7 of the research, `/shop/api/products?search=milch&market=...&serviceTypes=PICKUP&objectsPerPage=10&page=1`) reached the shop product search path that `robots.txt` disallows. It was a mistake: the file had not been read before that request. It answered 200 and was not repeated; no further request went to that path, and the plugin never uses it. This ADR names it so that the decision rests on what really happened.

### What REWE's terms say, and what could not be read

- The terms of the pickup service (state 01.01.2025) and of the delivery service (state 13.10.2023), read in archived copies, contain **no clause on bots, crawlers, automated reading or scraping**. Clause 5.2 of the pickup terms says prices named on rewe.de may differ from the prices valid at pickup in the chosen market, up and down.
- The page "Nutzungsbedingungen" (https://www.rewe.de/service/nutzungsbedingungen/) was **not read**. The archived copy of 24.11.2026 holds only the navigation. One plain GET with `curl` on 06.12.2026 at 00:35 CET (05.12.2026, 23:35 GMT) answered **403 with the header `cf-mitigated: challenge`**, a Cloudflare challenge page of 251 292 bytes. The rule of this decision applies to it as to any request: stop, no second try, no other client, no cookies. So **no clause can be quoted**, and whether the terms forbid automated reading is unknown (open point 1).
- REWE has not been asked and has given **no consent** and no interface for this. A request to REWE stays possible and would make the first open point obsolete.

## Decision (owner, 06.12.2026)

The owner answered "Ja" to the recommendation: **REWE is built.**

1. **The user picks his REWE market** through REWE's market selection (`GET https://www.rewe.de/shop/api/marketselection/zipcodes/<postcode>/services/pickup`, the postcode typed by the user). The chosen market becomes a stop of the Stores note with the chain and the market id, as for EDEKA.
2. **Prices come from the stationary product search.** On the user's tap, under the "When" rules of ADR 0012 (below), the plugin asks `GET https://www.rewe.de/api/stationary-product-search/products?query=<item>&wwIdent=<market id>` **once per item of the shopping list** and reads the current and the regular price.
3. **Never:** the shop product search (`/shop/api/products?search=...`, `robots.txt` disallows it), the offer and shop pages (behind Cloudflare), cookies, browser imitation, the app interface. **At any 403, 429 or challenge the chain stops** (see "Errors"). The plugin uses Obsidian's normal request (`requestUrl`) with Obsidian's own User-Agent and no other header.
4. **The user is told and decides** (see "The user is told"): one own-responsibility sentence as for EDEKA, when REWE is switched on; the wording is in choice 2, because no REWE clause was read.

### The "internal services" passage of ADR 0012 is amended for REWE

ADR 0012 keeps dm out because its prices come "only through internal services, which stay out". The **owner's decision goes the other way for REWE, for two named paths only**: the market selection and the stationary product search. **No general rule is made.** What this decision does not do:

- It does not open dm or any other retailer's internal service. ADR 0012's dm sentence stands for dm and is marked as amended for REWE only; nothing in this ADR examines dm's services. Another retailer's own service needs its own owner decision.
- It does not touch app interfaces: the REWE app interface (`rewerse` and similar), EDEKA's app gateway, Lidl Plus, keys, logins, cookie sessions and browser imitation stay out (ADR 0012, unchanged).

**The argument against, weighed openly.** REWE protects with a Cloudflare challenge exactly the pages from which these JSON paths are called (the research calls this the "side entrance" argument, B5 and table D). A plain GET to the JSON path got no challenge, so it is technically no circumvention: no challenge was solved, no cookie, no imitation. But it reaches around a protection that REWE put in front of its pages, and the owner should know that this is the weak point. The comparison with Penny does not carry over: Penny's `/.rest/offers` is loaded by a page that is open to a plain request (ADR 0012, ~line 166: "only the pages a browser loads when the user opens the chain's offers"), whereas a browser reaches REWE's paths only through pages the plugin must never request. This decision is therefore **an exception to that narrowing**, not an application of it. In favor stand: the paths are not closed by `robots.txt` (archived copy), they answer without challenge, cookie or key to an honest client with its own User-Agent, the plugin sends one request per item and only after a tap, and it stops at the first refusal. The owner decided for building on this balance; asking REWE (open point 1) would remove the doubt and remains the research's recommendation.

The places in ADR 0012 that carry REWE's exclusion get a mark ("amended 06.12.2026 for REWE by ADR 0018") and no text is deleted: the dm sentence (~line 306), "Not built: REWE ..." (~line 174), the "Reaffirmed" paragraph that repeats it (~line 592), "REWE, Netto and Rossmann are blocked by bot protection" (~line 305), "EDEKA, REWE, Netto, dm and Rossmann are not searched" (~line 376), the closing "Not built" bullet (~line 606), "Aldi Süd, Kaufland, Netto and REWE answered 403 to a plain request" (~line 30; true for the pages, still) and the flyer-photo line (~line 105; a flyer photo stays the way for REWE's offers). The line "private APIs of ... retailer apps (REWE ...)" (~line 42) is **not** amended: the stationary search is no app interface. The condition before a parser PR (~line 439) is **not** amended either; see "The user is told" and open point 1.

### The "When" rules (ADR 0012, unchanged)

A fetch of REWE prices starts only from the user's tap on "Plan" after the first-run notice was confirmed and its box left ticked, or when the user switched the automatic fetch on later (ADR 0012 "When"):

- at most **one try per chain and day**, only when something is due (an item has no fresh REWE price and no remembered miss), the day counts whatever the result;
- **never at start-up, on a timer or in the background**; nothing is sent while the device is offline; after `blocked` or `changed` no automatic fetch for 7 days, only the button;
- the market search runs only on a tap on "REWE-Märkte suchen" (one request per tap).

### The user is told and decides

- Where the user picks a REWE market, one sentence stands above the field, the button and the list: "REWEs Nutzungsbedingungen konnten nicht geprüft werden, REWE hat nicht zugestimmt. Wenn du REWE hier einschaltest, fragst du die Produktsuche deines Marktes auf eigene Verantwortung ab." (English: "REWE's terms of use could not be checked and REWE has not agreed. If you switch REWE on here, you query the product search of your market on your own responsibility.") The first-run notice has a sentence of its own when a REWE stop is in use, with "Mit Bestätigen" instead of "Wenn du REWE hier einschaltest".
- **This is not the EDEKA sentence word for word.** EDEKA's says that its terms forbid automatic reading, which is a fact quoted from EDEKA's terms. For REWE no clause was read, so the sentence must not claim one. Whether a REWE clause exists is open point 1. **If a readable text forbids automated reading, the rule of ADR 0012 (~line 439, "Conditions before a parser PR") applies unchanged: REWE is out, the implementing pull request is not merged, and the question goes back to the owner, who decides anew.** The sentence and this ADR then quote the clause with its date; a found clause is not a reason to merely reword the sentence and go on. The implementing pull request reads the page (or the owner's reading) first.
- **No chain is switched on by itself.** REWE is a chain only when the user picked a market; the radius search never reads REWE. The notice has a new version (the host list grows), so a device that confirmed an older notice is asked again and no automatic fetch runs for it until it confirmed.
- A user who does not want it picks no REWE market, or removes the stop or sets its use to `no`; nothing of REWE is asked then.

### What is fetched, and how much

| Request                                                                                    | When                                                                                | What is sent                                                          |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `GET https://www.rewe.de/shop/api/marketselection/zipcodes/<postcode>/services/pickup`     | the user taps "REWE-Märkte suchen" (one request per tap)                            | the typed postcode; the IP address; no cookie                         |
| `GET https://www.rewe.de/api/stationary-product-search/products?query=<item>&wwIdent=<id>` | a price fetch the user started under "When", once per due item of the shopping list | **the market id and the name of the item**; the IP address; no cookie |

- **Request budget.** One request per due item. **At most 40 items per run** (Engineer decision, below, lower than ADR 0012's 60 product pages per run and chain). The sample answer was about 4 KB for 12 results, so a run of 40 items reads about 160 KB, far below the 4 MB of the automatic fetch and the 12 MB of the button (ADR 0012, initial values). The market search is about 7 KB. Items beyond the cap are fetched on the next day they are due, items without any known price first; they are not dropped. Time: one request at a time for the host and half a second between requests (ADR 0012, "chains side by side"), so at least about 20 s for 40 items plus the answer times.
- **Size and time.** The size cap of 8 MB and the timeout of 30 s per request of ADR 0012 hold.
- **Privacy.** The **market id and the item names of the shopping list go to REWE** (and the postcode of the market search, and the device's address). That is more than the postcode of EDEKA's search: a whole list of what the user plans to cook reaches one retailer, item by item. The README list "Network use, accounts and privacy" says so in the implementing pull request, with the host `www.rewe.de` and nothing else (not `shop.rewe.de`, not `img.rewe-static.de`: the picture addresses of the answer are never fetched). The first-run notice names it.
- **Cookies and headers.** The answers set cookies (`rstp`, `mtc`, `_rdfa`, `MRefererUrl` and Cloudflare's `__cf_bm`, `_cfuvid`). The plugin sets no `Cookie` header and keeps no cookie of its own, and it sends no `Sec-Fetch-*` header and no referrer. **Whether `requestUrl` keeps and returns cookies by itself is unverified**, above all on a phone: if Obsidian Mobile uses the system's native HTTP layer with its shared cookie store, the Cloudflare cookies could be stored and sent back on the next of 40 requests, which would break "never cookies" unnoticed. The research ran on one desktop client only. This is open point 3 and part of the real test (choice 6).

### Errors: a real block is never worked around

A refusal (401, 403, 429, 503, header `cf-mitigated`, a challenge or "access denied" page, or an HTML page where JSON is expected) is `blocked` for the chain: no rows, the chain is paused for 7 days for the automatic fetch, **the host is not asked again in that run**, and it is never retried with other headers, cookies, addresses or a browser. An answer that is not understood (JSON of another shape, no `products` array, too many results without a plausible price) is `changed`: nothing is written, the earlier prices stay. A market that answers 404 (the research noted this for small formats such as Nahkauf in a third-party project) is "search for the market again", as for other chains.

### What is stored

Facts only, as for every chain: per product the title, the price in euro, the regular price, the pack text (`grammage`), the base price when one is given, the deposit (`refund`, shown and not compared, as ADR 0012 says for deposits), the article number as the row's id, and the fetch day. **No images** (the `image` address is never read), no brand text beyond the title, no commodity group (only to drop non-food, as for other chains), no `availableInOnlineShop`, and no text of a page. Rows go into the prices note of the chain (ADR 0012, one note per chain), whose header names the market.

## Choices by the Engineer (pending the owner's confirmation)

The owner's decision names the two paths, the tap and the rules. These details go beyond it and need Jakob's yes (or a change):

1. **At most 40 items per run**, one request each (the first buy name of an item; the second buy name of ADR 0012 is not tried for REWE). Unlike a chain with product pages, REWE costs one request per item and on the first run nearly the whole list is due, so the plan waits for REWE while the other chains run side by side with it: 40 items are about 20 s of pauses plus answer times (answer times unmeasured), where 60 would be about 30 s plus answers. **Order:** items with no known price for this chain first, then those with the oldest price; items beyond 40 wait for the next due day and are not dropped. The cap of 40 is below ADR 0012's 60 on purpose; the owner may raise it.
2. **The own-responsibility sentence differs from EDEKA's** where it must (see "The user is told"): no claim about a clause that was not read.
3. **How the two prices are stored.** The regular price (`regular`) is stored as the chain's regular price of the product. When `current` is lower than `regular`, the plugin stores `current` as an offer row **valid only on the fetch day** (REWE gives no end day; the next fetch replaces it), so the plan does not carry an unknown end into the following week. What `regular` and `current` mean is unverified: in 12 of 12 sample results they were equal, and REWE may mean a market's own price or a promotion by `current`. The real test (below) looks at several items.
4. **Price of the shelf, not the online shop.** The stationary search is the shelf range of the chosen market. Clause 5.2 says online prices may differ from the shelf prices; the shelf prices are what the plan wants. Whether the shelf prices differ between markets is unverified (only one market was asked); the plan names the market it uses, as for other chains.
5. **The market search lists only pickup markets** (the path ends in `/services/pickup`). A market that does not offer pickup may not appear; the search says so in one line, as the EDEKA search does for results without an offer page.
6. **A real test before the merge of the implementation**, as done for EDEKA: two requests through Obsidian's `requestUrl` in real Obsidian (the e2e harness) with Obsidian's own User-Agent, one market search for the public sample postcode 10115 and one stationary search for an item in a market it listed, result recorded in the pull request. **Cookies:** the test sends two requests one after the other and checks that the second carries no `Cookie` header, by sending the same two requests through `requestUrl` to a local test server that sets cookies and logs the request headers (on the desktop in the e2e harness, and from a phone against the same server in the local network). The research requests were sent by a plain client with another User-Agent and from one address; whether `requestUrl` gets a 200 from Cloudflare is unverified. If it does not, REWE stays unbuilt and is not worked around.
7. **A phone was not tested**: neither the User-Agent nor the cookie behavior of `requestUrl` there. Until the cookie check passes on a platform, REWE is not offered on that platform (Engineer choice; the desktop alone is possible).

## Open points for the owner

1. **REWE's terms of use.** The page could not be read (challenge). The owner may read it in a browser and tell the clause, if any; a clause that forbids automated reading puts REWE out under the rule of ADR 0012 (~line 439). He may also ask REWE (the imprint names an address; unverified here) for consent for the stationary search only.
2. **Current `robots.txt`.** Only the archived copy of 03.05.2026 is verified. The implementing pull request reads the live file once with a plain GET and stops if the stationary search or the market selection is disallowed now.
3. **Cookies, above all on a phone** (see "Cookies and headers"): the check of choice 6 decides whether REWE may run there.
4. **Choice 3** (the two prices) and **choice 1** (the cap and the order).

## Consequences

- **Network.** Two new requests, both only after a tap by the user: the market search and the stationary search per due item. `www.rewe.de` joins the host list of the README and of the first-run notice (`NOTICE_VERSION` gets a new value). The README list says that the market id and the item names go to REWE.
- **Internal services.** No general rule is added to ADR 0012. REWE's two paths are an owner decision for REWE alone, an exception to ADR 0012's "only the pages a browser loads"; app interfaces stay out, and dm and every other retailer's own service need their own owner decision.
- **Chain list.** REWE moves from "Not built" to a chain with a market, as EDEKA did; Rossmann, Netto and Marktkauf stay "not available".
- **If REWE objects** or the terms turn out to forbid it, or a court or an authority says so, the chain is removed in the next release (Engineer choice, to be confirmed by the owner, as for EDEKA).
- **Implementation** is issue [#423](https://github.com/JakobBolenbach/better-cooking/issues/423): market pick like EDEKA's, the terms check and the cookie check of the open points, `src/chains/rewe*.ts`, fixtures with invented values, the real `requestUrl` test, README entry, notice version, `docs/architecture.md` rows, CHANGELOG. This ADR changes no code.
- **Tests** use self-written answers that copy the structure (field names) of the two JSON services with invented markets, products and prices; no real answer is committed.

## Alternatives

- **The shop product search:** closed by `robots.txt` and its prices may differ from the shelf; refused.
- **The offers page or the shop pages:** behind a Cloudflare challenge; refused, never circumvented.
- **The app interface:** needs a certificate from the app; refused (ADR 0012).
- **Asking REWE first and building only with its consent:** the research recommended it; the owner decided to build and to ask later (open point 1).
- **Receipts and hand prices only (status quo):** works without REWE, but leaves the regular prices of a large chain empty.
