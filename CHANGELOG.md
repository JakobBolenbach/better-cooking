# Changelog

All notable changes to this project are documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- **Imported titles can no longer open inline code or markup (#288).** A step or group name with a backslash, a `*` or a bracket next to a backtick was changed after it had been made harmless, so the backtick could become active inline code (a Dataview query runs with inline DataviewJS on); a colon at the end of a step name ("Prep::") could turn into a Dataview field, and brackets removed from a group title in the guessed step lists could glue characters together into an embed, a link or HTML. Titles are now cleaned first and made harmless last, the guessed step lists are made harmless as a whole, and a note read back for a translation, an improvement or "Fetch again" is taken back to plain data in one place (title, description, groups, steps, step lists, tips), so no backslashes are added in front of backticks any more.

- **Store and market names can no longer turn into markup in the Stores note (#293).** A store name was cleaned (brackets removed, cut at 40 characters) after it had been made harmless, so text like `<[img src=…>` became an HTML tag in the heading. The name is now cleaned and cut first and made harmless last, and a longer result is shortened so the reader sees the same name. Renaming a store no longer makes the price rows' store cell harmless twice.
- **A store name with backticks keeps one escape and no live backtick in its prices link (#293).** The name was read from the heading with the escape still in it, so the link to the prices note got live backticks and the note title was escaped twice. Section names are now read as plain text, and the prices note name has no backtick.
- **A group or step title with a leading `*` and a space keeps no space (#293).** `* Teig` was written as ` Teig`, so the bold title was no title any more.
- **Translating or improving a recipe no longer takes a backslash from its category or yield (#293).** One list now says which fields are note text and which are frontmatter.

### Changed

- **Shopping plan: pieces against weight (#238).** "2 Zwiebeln" are now priced from a price by weight ("per kg", a "2-kg-Netz"): the plan uses a typical weight for a medium piece (about 30 fruits and vegetables such as onion, potato, carrot, tomato, pepper, lemon, banana; a clove of garlic is 5 g), rounded up, and picks the packs or the loose price from it. The line says "≈ 200 g (estimated)". Per store an exact price wins: a price per piece or a pack of pieces is used before any estimate. Eggs, avocados and anything without a weight stay unpriced, and a can ("2 Dosen") is never estimated or joined with fresh pieces; dried, pickled or roasted goods have no piece weight. This replaces "the plan never guesses between pieces and weight". Inside, a reader for retailer size texts ("500-g-Packung", "6 x 1,5 l", "je 100 g") with a check against the unit price is ready for the price fetching that follows; nothing is fetched yet. Pieces and grams of one ingredient ("300 g onions" and "2 onions") are planned as one need, so a net is not counted twice; the line shows "≈ 500 g" and "incl. 2 pcs estimated", and a store that only has a price per piece gets the need back in pieces (rounded up); where a store has both, the cheaper of the two counts and a per-piece line shows the pieces priced ("≈ 5 pcs, estimated"). The size reader will treat "1 kg" of produce as a price per kg ("Bananen, 1 kg" is loose) once fetched prices use it.
- **Shopping, less typing (#238).** The **cost per extra store** and the **cost per km** are now under **More settings** at the end of Shopping list and stores; the km cost counts only if every store in the plan has a distance in the Stores note. A hand-written `- Distance:` line is still read. The entries below describe the stages as released.

### Added

- **Shopping plan: fetched prices from a note (#238, ADR 0012 amendment).** The plan now reads a note per store in the folder `Preise/` (`Prices/`) next to the Stores note, with that store's offers and regular prices (the plugin will write these notes when prices are fetched; for now you can write one by hand and it is read). Each plan line names the product it priced (for example "Gemüsezwiebeln, 2 kg") and has two buttons: **Not this product** and **Always this one** (written to the product choices table of the Stores note; tap "Always this one" again to take it back). A store shows how many items it has a price for ("Prices known for 12 of 30 items"). A newer fetched regular price replaces an older hand-written one for the same store and item, but only for a need the fetched price can price (fresh and tinned goods of one name are separate needs; same day: yours wins; a price without a date stays), a struck-through "statt" price counts as an "earlier price" only where nothing better is known, and a note that is damaged is ignored and named. A store section can have the lines `Chain`, `Market`, `Region` and `Prices` (read now, written by the fetch); renaming a store renames its prices note, removing it moves the note to the trash. Where you chose a product that costs more than the cheapest usable one the store has, the line says how much more; a "Not this product" tap shows an Undo bar. Fresh and tinned goods of one name ("500 g Tomaten", "2 Dosen Tomaten") are priced separately. Lines of your own under the labels Chain, Market, Region or Prices stay yours. A product the AI rated as a poor match is used only when nothing else can be priced, and is marked. Text that starts with a backtick can no longer run as inline code in imported notes or in the prices note. Nothing changes without such a note.
- **A picture for recipes saved from AI ideas (#267, ADR 0013).** **Save as recipe** in "What can I cook?" now gives the note a cover. If your AI provider can make pictures (OpenAI, Google Gemini with a paid key), your AI makes one with the same key, started together with the recipe; because that costs a few cents, Better Cooking asks once and remembers (Settings → AI and import → **Pictures from your AI**, with **Image model**). Otherwise, or if that fails, a freely licensed photo is searched on Openverse with an English term your AI writes, with author, licence and link written under the picture (**Look for a free photo** turns it off). If nothing fits, a drawing of the kind of dish (soup, pasta, salad, baking, bread, meat, fish, vegetables, dessert, breakfast) replaces the grey cutlery icon. A line under the picture says where it comes from, so a picture made by the AI is marked as such; the recipe page shows that line over the picture, and translations keep it. A slow picture service never holds back the recipe (after 90 seconds for the AI picture, 20 for the photo, the next step takes over). Only the lines Better Cooking writes itself under a cover (Photo:, Picture made by your AI, Illustration by Better Cooking, and the German forms) show as the credit on the recipe page; a callout or your own quote under the cover stays as it is. On a narrow screen or a narrow pane the credit sits under the picture. Changing the AI provider or its address, in whatever way (also by hand or from another device), asks about pictures again and ignores the old image model, because the price and the model were the old provider's.
- **Shopping plan (#238, stage 1, part 2).** A button **Plan** on the shopping list opens a page that plans your open items from the prices in your Stores note. **Best plan (at most 3 stores)** tries every set of stores and takes the cheapest, counting a cost for each extra store and, when every store has a `- Distance:` line you wrote in the note, the trip (0.30 EUR per km); **Only these stores** shows what to buy where in the stores you tick. The better price wins, offer or regular. Per store you see the items with the list's amount and, for packs, how many ("2 × 1 l milk"), the price (an offer shows its dates, an app-only price is marked, a regular price shows when you saw it, an old one is flagged), a subtotal and the total, which says how many items it leaves out. Items the plan does not cover are listed with the cheapest store elsewhere or the reason: no price yet, only offers that are over, or prices that do not fit ("prices by weight, the list has pieces"); amounts of one ingredient on the list add up, and a can with a size ("2 Dosen (400 g)") counts as 800 g. A price for a general item (Mehl) is a fallback for a more specific one (Weizenmehl) by the same rule as "What can I cook?", for packs only and only where a store has no price of its own. Hints name a store you visit for one or two items only and what it costs. Under **More settings** you find the cost per extra store. The page keeps your choice while you look at Stores & prices. New settings under **Shopping list and stores**: stores per plan, app-only prices and the age after which a regular price is marked old. Price rows can say "per piece", "je Stück" or "1 Stück". Nothing is fetched and nothing is written.
- **Stores and prices (#238, stage 1, part 1).** A new page **Stores & prices**, reached by a button at the top of the shopping list and from Settings → Shopping list and stores. Enter the stores you shop at (name, optionally a place) and a price book, added with the secondary button **Price by hand**: store, item, brand, price, amount, offer dates, the day you saw it, the source and an "app only" mark. It is kept in one note, `Stores.md` or `Läden.md` next to the shopping list (setting **Stores note**), as `## Store` sections and one table; German and English labels are read, the note language is written, and the plugin changes only its own lines and rows. Nothing is fetched. The shopping plan uses it (see below).
- **Assumed steps from videos (#222, stage 1 part B).** A step that ends with `(Annahme: …)` / `(Assumption: …)` counts as guessed. A recipe with guessed steps is `partial` with the plugin's own line "1 of 3 steps assumed." (whatever a processor writes; it never touches `open`), and the recipe page says "1 of 3 steps are assumptions" with the button **Assumptions are right**: one click confirms them, lifts `partial` unless another reason remains, and offers Undo. Merges, closing a first version, the recipe editor, notes the plugin builds (saved proposals, translations, ideas) and arriving processor notes keep the line and the state in sync; older notes improved by Claude that have `(Annahme)` markers may show as partial after the next change; a confirmation or fingerprint that a processor writes is dropped on arrival.
- **How video reading works.** A new entry in Settings, category **AI and import**, and a link in the import dialog (for a video post when a processor is set up) explain in plain words what the routine does, what you need (routine, Apify, allowed domains, optional Gemini key), what it costs, where the video goes, what happens without each part, where the result shows up and how to confirm assumptions. The user guide has a section **Recipes from videos**.
- **Loyalty cards (#238, ADR 0012, stage 1).** A new page **Cards**, reached from a small link on the shopping list and from Settings → Shopping list and stores. Add cards with a name, a type (EAN-13, EAN-8, Code 128, or app only), a number and optionally a photo; tap a card at the till and it fills the screen on white with a large centred barcode and the number in clear text under it, or the photo, or "Open the … app". A number that does not fit its type (wrong length or check digit) is shown large at once with a line saying why. The cards live in a note (new setting **Cards note**, default `Kundenkarten.md` / `Loyalty cards.md`, one `## <Card>` section each); the plugin changes only the card you save, a photo you pick is saved in the vault's attachment folder. The note and photos sync like every note, so a vault in a public git repository or a shared folder shows the numbers. PIN and passwords are never read or shown. No network.
- **Settings in the view.** A row **Settings** below the lists in the navigation (on a phone in the menu) opens a page with every option of the plugin, so Obsidian's settings tab is not needed any more. The options are sorted into seven categories (AI and import, Recipe folder and notes, Shopping list and stores, Meal plan, Cooking mode and timers, Look and language, Advanced), each with a line in plain words; on a phone a category opens a page of its own with a back arrow (Esc goes back one level). Every option has one short sentence, and **More** shows the long explanation. Texts are saved while you type, nothing is lost when you leave. At the top of **AI and import** and **Recipe folder and notes** stand the guided changes: **Change AI** (only provider, model and key) with the same connection test, **Change how recipes come in**, **Change recipe folder**; **Back** saves nothing, the step's own button saves. **Run the setup again** is under **Advanced**. Obsidian's settings tab keeps working: both are drawn from one definition and read and write the same values, also after a change from another device. Secrets are never shown (#219, #250).
- **Shopping list by category, A–Z or Z–A.** Three buttons above the shopping list choose the order of the open items. **By category** (the default) groups the items of each section under small headings in the order a typical German supermarket is walked: produce, bread and bakery, dairy and chilled, meat and fish, dry goods, cans and jars, spices, oil and vinegar, sweets and snacks, frozen, drinks, household, more. The categories come from a small own word list in German and English; an item it does not know goes to "More". **A–Z** and **Z–A** sort by name, ignoring case and following the alphabet of the interface language. Ticked items stay in "Done". It is only a view: the note is not changed, ticking and removing work as before, and the choice is remembered per device. The plain note order is no longer offered as a view: category is the default, A–Z and Z–A are the alternatives (#233, #247).
- **What can I cook?** A new page under Shopping & planning: type what you have at home, and your recipes are listed with the ones missing least first, with what is missing; one button puts the missing items on the shopping list. Salt, pepper, water and cooking oil count as there, optional lines never as missing, and a different kind stays different ("coconut milk" is no "milk"). No AI, nothing is stored or sent (#198).
- **What can I cook? in your own words (#249, part 1).** The field is a big text box for sentences, also dictated with the keyboard of your phone: "I still have some tomatoes, half a pack of spaghetti and cream" or "Ich hab noch ein paar Tomaten, eine halbe Packung Spaghetti und Sahne". Commas, "and"/"und", line breaks, "&" and "+" separate the items, and "with"/"mit" ends one ("Tortellini mit Spinat" is "Tortellini"); amounts, packaging, filler words and where it is ("im Kühlschrank") are dropped, plural and singular are the same, and a typo in a longer word is corrected to a word of your own recipes when only one fits. What you say you do not have, need or want to buy, or that is gone ("keine Eier", "ich brauche Milch", "Eier und Milch sind alle"), and what you only want to cook never counts as there. Under the field, **Understood:** shows the reading as chips; tap the cross of a chip to take it away. With an own AI set up, **Read with my AI** sends the text to it on your click and its list replaces the chips; without a click, or without an own AI, nothing leaves your device. The strict rules stay: "sour cream" is no "cream".
- **What can I cook? Ideas from your AI (#249, part 2).** With an own AI set up, a section **Ideas from your AI** below the results has **Suggest recipes**: on your click your AI gets the ingredients shown as chips and the language of your notes, and suggests three recipe ideas that mainly use what you have, each with a one-line description, what it uses and what is missing. **More suggestions** asks for three more and names the titles already given, so nothing repeats. **Save as recipe** asks your AI for the full recipe and creates a normal recipe note (to try, no source address, marked "Suggested by your AI") that opens. Nothing is sent before a click. Update all your devices together: an older version does not know the marking "Suggested by your AI" and can overwrite it when it rewrites such a note.
- The example recipe of the first-start guide comes with a picture: a small drawn bowl of tomato soup, shipped inside the plugin and saved as its cover (#228).

### Fixed

- **What can I cook?: a small word after "gone" no longer keeps the item (#279).** "The milk is out too", "die Milch ist weg mir" and "Milch fehlt mir jetzt" read like the same sentence without the last word: the item stays out. Closing words (too, mir, uns, komplett, völlig, unfortunately) may be followed by fillers such as now, already, jetzt or schon. A filler alone ("gone now", "ist aus jetzt", "fehlt jetzt") changes nothing and keeps the cautious reading of the sentence without it, so a miss is still preferred to a false "there". What follows a gone marker no longer has to be on a list of fillers: if no name follows ("as well", "for now", "seit gestern", "bei uns"), the marker counts; A time, place or purpose word right after the marker (seit, bei, für, wegen, since, for, at) counts too, whatever noun follows ("Die Milch ist aus seit dem Wochenende"). "Tomaten aus der Dose", "Mais aus Glas", "Kichererbsen aus 1 Dose", "Eier, alle 10 Stück" and "alle Eier" still do not. The nouns of such an adverbial are no name ("die Milch ist alle seit der Party" names Milch only, so "Milch" from an earlier clause is still dropped), and "Tomatoes out of a tin" or "beans out of a can" read as there, like "aus der Dose".
- **What can I cook?: "Milch ist alle" no longer drops the items before it (#265).** In "Im Kühlschrank sind noch Eier und Butter, Milch ist leider alle" only the milk is left out now and Eier and Butter count as there; the same for "Milch fehlt" and "the milk is gone". This holds after a statement of its own ("sind noch Eier", "es gibt noch Reis", "ist noch Käse", "liegen Eier", "there's rice") and with "the milk is all gone". A bare list ("Eier und Milch ist alle"), "sind alle"/"fehlen" and a summing-up word ("beides ist alle", "everything is gone") still mean all the pieces before, so a miss is preferred to a false "there"; a statement of its own and what "und" adds to it end that reach ("Milch und Mehl fehlen" keeps Eier und Butter). A single piece added with "und" ("Eier, Milch und Butter ist alle", also with a comma before "und") is part of a list and drops everything before it up to a verb of having of your own ("Ich habe Nudeln und Milch ist alle" keeps the noodles). A piece with only a comma in front ("Ich habe Eier, Butter, Milch ist alle") drops the pieces back to the first one that is a statement of its own or has "und" to one, so Butter is not counted as there either.
- Headings keep their own style again: Obsidian's heading style had overridden the gap below and the muted colour of several headings. Affected: the section and category headings of the shopping list (a store heading sat flush on the first category and looked like one), the section headings of the start page (imports, failed imports, improvements, recipes), the ingredient group titles on the recipe page, the headings in the editor, the shopping plan page, the stores page, the setup pages and "What's new". The heading "Other" above the first category is gone too: the items above the first heading of the list note now show without a section heading (#266).
- Shopping list: a tap on a recipe chip now shows only that recipe's lines (a line several recipes share counts for each; own items are hidden; Done is filtered too, and **Remove done items** is hidden meanwhile) and a second tap shows all again, with a note "Showing only: …" and **Show all**. The X next to the chip is its own button now and asks whether to remove the recipe's ingredients; before, the X was only decoration and a tap on it did the same as a tap on the chip. Nothing is written and the filter is not remembered (#248).
- The recipe page no longer says "The improvement is no longer running" while the proposal of that recipe waits as a card in the import area (the note carries another job ID, for example after a sync conflict). The page now says that an improved version is ready and offers "View and apply" like the card (#221).
- A recipe whose caption only lists the ingredients and says "preheat the oven" is no longer marked as finished: when every step only sets the oven, prepares the tin or serves, the note says `partial` with the reason "The steps only cover oven, tin or serving; the preparation is missing (in posts often only in the video)." Such a caption is also no longer taken as a complete recipe, so links in the post are followed first, and with "Automatic", Claude or GitHub set up and the first version at once switched off, such a post now goes to the processor, as the rule for incomplete captions says (#220).

### Fixed

- **"Read with my AI" now shows what it did (#264).** A line under the button says what your AI read differently from the plugin ("Deine KI hat 2 Zutaten mehr erkannt: Ei, Butter" or "Deine KI liest dasselbe wie das Plugin"), compared by ingredient so a spelling alone does not count; chips the AI added are marked **+ KI**; on an empty field the button says what to do. Your AI now keeps the names in the language of your text, with an example in the language of your notes (before, the instructions and the example were English, which made matching worse). Ideas from your AI are no longer cleared by a change of spelling ("Tomaten" to "Tomate"); the AI's reading stays when the text did not change, and a real change says that the reading is back to without AI (the note stays while you go on typing, until you read again or clear the field). The button is prominent only when the plugin's own reading of the resting text finds nothing or little (not for an empty field, and it does not jump while you type), otherwise a quiet link.

## [1.1.0] - 2026-11-30

A setup guide for the first start, presets and a connection test for your own AI, a hint on what is new after an update, and fixes for improvement proposals.

### Added

- A first-start guide inside the Better Cooking view (#195): language, recipe folder (existing folders listed with their recipe count, the fullest first), how recipes are added (without AI, your own AI with provider, key and connection test, or Claude or GitHub), and your first recipe (paste a link, add a small example recipe, or start empty). Every step can be skipped. It opens once for new installations and for existing users after the update, shows what is already set up, is stored per vault (`setupSeen`) and waits for the hint on what is new. Run it again with the command **Run the setup again** or the button in the settings (**Run the setup again**).
- Own AI: presets for OpenAI, Anthropic, Google Gemini, Mistral, OpenRouter, Groq, Cohere, Ollama and LM Studio fill in the address and a suggested model, say whether a key is needed and link to where you get one; and a **Test connection** button that tells you in plain words whether address, key and model work before your first import (#197). The saved AI key is sent only to the address it was saved for, so switching the provider never sends it to another one. Update Better Cooking on all your devices: older versions send the key to the address in the settings.
- After an update, Better Cooking tells you once what is new (#196): a short hint at the top of the overview opens the highlights of every version since the last one you saw, with a link to the full changelog. The texts ship with the plugin, the last seen version is kept per device. A new installation shows nothing. Turn it off with the setting **Show what's new after updates**; the command **Show what's new** opens the list at any time.

### Fixed

- Own AI: a model that refuses `temperature: 0` (reasoning models such as OpenAI's `gpt-6-luna`, the OpenAI preset's model) no longer fails the import and the connection test; the request is sent once more without it (#211).
- An improvement that already waits for your review is no longer applied without a click after a restart or a change to the recipe; only **Apply** or **Discard** ends it (#201).
- An improvement discarded on another device is no longer reported as "No improvement arrived" on the device that started it: once the plugin settings have synced, that device closes the first version with the reason, tells you once and stops waiting (#160). Needs Better Cooking 1.1 on both devices and a sync that copies whole files (Obsidian Sync, iCloud and similar); with Obsidian Git the plugin settings of both devices conflict in this case and the job still times out as before (#231).
- First-start guide: a tap anywhere on a card's title or text chooses the way of importing, not only on its title row; the guide ends on a page "All set" that says the setup is done and then opens the import, the example recipe or your recipes; and the model can be chosen for every AI provider, filled in with the suggestion (#218).
- First-start guide: **Paste a link** opens the import over the guide, and after sending you come back to "All set", which says what happens next (you do not wait for Claude or GitHub); the first-recipe step no longer has a second "Next" that did the same as "Go to my recipes" (#225).

## [1.0.4] - 2026-11-30

Fixes after the listing: tablet buttons, list notes with another spelling, a hidden review that blocked feedback, and a clearer "Fetch again" dialog.

### Fixed

- A waiting improvement whose recipe lost its job ID no longer blocks feedback with a hint to a banner that is not there; it stays where it is and counts again when the job ID is back, a new feedback or improvement turns it into a card, and deleting a recipe also removes it (#146).
- Tablets: Obsidian's button padding no longer overrides the plugin's buttons, so recipe cards show their image edge to edge again (#185).
- Shopping list, meal plan and calendar file: a note, calendar file or folder that differs only in letter case or Unicode form (for example on macOS, iOS or after a sync) is found and used instead of failing with "File already exists."; on Linux an existing file of another spelling is now used instead of a second one being created (#150).
- The "Fetch again" dialog no longer says that Claude and GitHub only create new notes; it points to "Improve with …" and feedback instead (#186).

## [1.0.3] - 2026-11-29

The last warning of the community directory scan is gone.

### Fixed

- Directory scan: the last warning, in the preview's stand-in for `createEl`, is gone (#190).

## [1.0.2] - 2026-11-29

The last warnings of the community directory scan are gone.

### Fixed

- Directory scan: no more warnings for the preview code and CSS; the strike-through on ticked ingredients and done shopping items now has the text colour (#187).

## [1.0.1] - 2026-11-29

A clear review dialog for improvements, the cleanup of the community directory scan, and a new license: AGPL-3.0-or-later with a commercial license option.

### Changed

- The review of an improved version is easier to understand (#176): it starts with one sentence ("Claude improved: description, times, ingredients, steps 7 → 10"), one main button **Apply** (the current version is backed up, you can undo), **Not now** and **Discard improvement**. The choice per part is only behind **Choose parts**, with a readable before and after (times like on the recipe page, ingredient groups as headings, numbered steps, lists). Parts you edited by hand are not chosen and say so. If the plugin cannot tell your edits (no fingerprint), every part is chosen and the dialog says so. **Fetch again** and feedback use the same list.
- **Undo** is offered after every apply: review, **Fetch again** and feedback now too, not only after an automatic improvement.
- Cleaned up the findings of the Community Directory scan of 1.0.0 (#177): no `!important` and no `all: unset` in the styles, no `clip-path`, no promise-returning callbacks in the settings, elements created with `createEl`/`createDiv`. Nothing changes in how Better Cooking looks or behaves. The README now explains why the vault is listed and when the clipboard is used.
- License: from the next release, and on `main` from this change on, Better Cooking is licensed under the AGPL-3.0-or-later, with commercial licenses on request (#178, [ADR 0010](docs/adr/0010-agpl-with-a-commercial-license-option.md)). Versions up to 1.0.0 stay under the PolyForm Noncommercial License 1.0.0.

### Fixed

- Applying an improvement to a note without a fingerprint wrote an empty `import_hash: "v1"`, so afterwards every part counted as edited by you. A merge now writes the fingerprint of every part it takes, and an empty "v1" counts as no fingerprint (#176).

## [1.0.0] - 2026-11-28

First stable version, for the Obsidian Community Directory. The note format is stable from here on. A first version from a post is now always improved by Claude or GitHub when one is set up, any recipe can be improved with one click, and a proposal that lost its note can be reviewed and applied.

### Added

- "Improve with Claude" (or GitHub) in the "⋯" menu and next to the line "Read without AI …" for a recipe that the processor did not read (#171). It sends one improvement run without a hint, only on your click; for a note without a link a short question says first that the recipe text goes to the processor. The feedback dialog also accepts an empty hint when it sends to Claude or GitHub.
- A proposal that cannot find its note because a sync overwrote the rebinding now gets a card “Improvement for recipe” with "View and apply" and "Discard" instead of waiting forever (#171). "View and apply" changes nothing until you press "Apply" in the review: then the proposal is merged in one step (backup, hand edits protected, Undo). The waiting card says since when it waits and until when at most.
- The recipe page keeps saying when an improvement ended without a result, whether it was a first version, feedback or "Improve with …" (#171): "Improvement by Claude not started: reason" or "No improvement arrived", with "Retry" and "Close". The line goes away when a new run starts, when you close it, or after 7 days.

### Changed

- With Claude or GitHub set up, every first version from a post is improved afterwards, also with "Automatic" and also when it looks complete (#171). A run can use quota or cost money at the processor; the import dialog says so before sending.
- A failed or timed-out improvement no longer shows as a second card "Import failed" in the overview once its recipe shows the line (#171).

## [0.9.3] - 2026-11-28

The ingredients of a step can now be written into the note, so cooking mode shows exactly those, and AI or Claude can correct them; the guessing for older notes is much better. The recipe page says how a recipe was read, and the pull button says what it does.

### Fixed

- Cooking mode, "In this step" for recipes without an explicit ingredients line (#162): a name that is in several groups and that the step does not decide (egg white, salt and icing sugar in a dough and a glaze) goes to the group the neighbouring steps use; lower-case descriptive words ("kalte Reife", "frischem Schnittlauch", English "fresh", "ground") no longer hit an ingredient; compounds for known intermediates ("Hefewasser", "Knoblauch-Dip", "Zuckerguss", "Zimtzucker") do not hit their first part, while "Knoblauchzehen" or "Rosmarinzweigen" still do; a recipe written in lower case throughout keeps its hits; "salzen", "pfeffern", "mehlen", "ölen" hit their ingredient; "Öl" now finds "Olivenöl extra vergine".

### Added

- The recipe page now says how a recipe was read, in the line with author and source: "Read without AI (recipe data of the page)", "Read without AI (recognised from the text)", "Read with your AI" or "Read by Claude or GitHub". The plugin records it in the new field `import_weg` (`import_via` in English notes) of every note it writes, and sets it again when "Fetch again", feedback with your AI or an applied improvement writes the note. Notes from Claude or GitHub (with `auftrag`) show "Claude or GitHub" without any change in the routine; older notes show nothing. The field is no part of the import fingerprint and no hand edit (#155, [ADR 0008](docs/adr/0008-record-how-a-recipe-was-read.md)).
- Explicit ingredients per step ([ADR 0009](docs/adr/0009-ingredients-per-step.md), part of #162): an indented line under a step, `   - Zutaten: Eiweiß, Salz (Glasur), 285 g Wasser` (`Ingredients:` in English notes), names as in the ingredient list, an own amount for a part, the group in brackets if the name is in several groups. Cooking mode shows exactly these ingredients in "In this step", scaled; once a recipe has such a line, steps without one show none (guessing only for recipes without any line); `Zutaten: keine` says "none" explicitly. The recipe page shows the line small below the step. The own AI import, "Fetch again with a hint", feedback and translations write it, the recipe editor has a field for it per step, and the import contract recommends it to processors. A version without this reader shows the line in the step's text; this one reads it again from there, and an improvement that brings no lines keeps the lines of the note.

### Changed

- The import card's sync button is now "Pull now" ("Jetzt abrufen") and says it fetches new files through Obsidian Git. It works with "Sync during an import" off, says when to try again after a recent pull, shows "Pulling ..." only while the command runs and then "Waiting for the recipe ..." for up to a minute (a new press pulls again), and says honestly when nothing has arrived yet. Without Obsidian Git it is hidden and the card says the recipe arrives with your own sync (#163).

## [0.9.2] - 2026-11-27

From the iPhone test of 0.9: timers as a small bubble you can move, the right ingredients per step in cooking mode, and a clear word when a post cannot be read and no first version comes.

### Fixed

- A social media post that the plugin cannot read itself (Instagram often sends no caption without a login) and that therefore goes to Claude or GitHub as a normal job now says so, in the import dialog and on the job's card: why it could not be read, that the processor fetches the recipe completely (a few minutes), and, with "Erste Fassung sofort" on, that there is no first version right away. Nothing changes in how the post is read (#156).
- An improved version whose note has not reached this device yet (feedback was sent on another device that has not synced) is no longer offered as "Save as a new recipe", which made a duplicate. The card is neutral ("Waiting for another device") and offers only "Discard" (which removes the proposal on all devices), with a link to the recipe with the same source. After at least 24 hours it ends as "Not expected any more" if such a recipe exists, otherwise as "Recipe not found" as before. If the note arrives later, the device that started the improvement gets ten minutes to apply it first (#156).
- Cooking mode: "In this step" lists fewer ingredients the step does not use (#153). Verbs written like nouns ("nach dem Backen", "after baking") no longer hit "Backpulver" or "baking powder", truncated compounds ("Vollmilch- oder Zartbitterschokolade") are completed before matching, and when several ingredients share a name ("100 ml Milch", "1 Tasse Milch") the step's amount and the group whose other ingredients the step uses or that it names ("Boden", "Creme", "zum Tränken") decide.

### Changed

- Timers are a small round bubble instead of a bar: it shows the remaining time of the next timer with a progress ring and the number of the others, pulses when one is over (a tap on it then stops the alarm and opens the list), and opens on a tap to the full list on a card of its own (pause, +1 min, remove, stop). Close it with the bubble, the close button, Esc or a tap outside. Drag it anywhere with finger or mouse; it snaps to the nearest side, stays inside the view and the safe areas, and the position is kept per device, not in the synced settings. By default it sits at the bottom right and never rests on the cooking mode buttons; pages keep room for it at the bottom (#154).

## [0.9.1] - 2026-11-27

Fixes from the first test of 0.9 in Obsidian: no false "Improved version ready", no hanging import when a file name differs only in case, and the own palette is called "Better Cooking".

### Fixed

- "Fetch recipe" no longer spins forever when saving fails (and remembering the cover address can no longer fail a saved note): the dialog shows the error, and the cover image saved before the failed note is removed again (#147). The translate, attempt, retry, remove, sync and orphan buttons end their busy state and show the error the same way.
- A new recipe, image or backup no longer collides with an existing file whose name differs only in case or Unicode form (Windows, macOS, iOS): it gets the next number instead of an error, and an existing subfolder in another spelling (for example `bilder`, `Vorversionen`) is used instead of a second one; the recipe folder itself is still read exactly as set (#148).
- A recipe without a job ID (every recipe not imported by Claude or GitHub: written by hand, pasted, read by the plugin or your own AI) no longer shows "Improved version ready" (#144).

### Changed

- README: new screenshots of the current version and a section on editing, deleting and feedback; screenshots for the Obsidian community directory in `docs/listing/`.
- The plugin's own palette is called "Better Cooking" instead of "Kitchen" and stays the default; the stored setting is unchanged, so nothing has to be set again (#14).

## [0.9.0] - 2026-11-27

Your own corrections: edit a recipe by hand (hand edits survive "Fetch again"), delete a recipe completely, say what is wrong and fetch again with that hint, and a social post shows up at once as a first version that Claude or GitHub improves later.

### Changed

- Ingredients, steps and tips that start like Markdown syntax (a dash, a number with a dot, `#`, `>` and so on) are written with a backslash in front, as before; the plugin now shows them without the backslash (also on the page, in cooking mode and in the shopping list). The shopping list's fingerprint of a recipe (`recipeSig`) therefore changes for such ingredients once, which can show their old amounts as "unsure" until the recipe is added again (#131).
- The language of the key facts line and of new headings that "Fetch again" or the recipe editor write follows the headings of the note first, then its key facts line, then the setting "Language of new notes" (before: the key facts line, then the setting) (#131).

### Added

- Feedback on a recipe (#120, part of #118). The menu "⋯" has a new item "Something wrong? Fetch again with feedback": say what is wrong (up to 1000 characters) and the recipe is read again with that. With your own AI set up, it reads the page text (or the caption of a post, read again, or the note's own text) together with the recipe and your feedback, and may take facts from it ("bake at 200 °C"); you get the normal change list of "Fetch again" (your hand edits stay) and nothing is written before "Update". Without your own AI but with Claude or GitHub, "Send to Claude" starts an improvement job with your feedback; the proposal is merged or shown for review like other improvements. With nothing set up the dialog offers "Edit by hand". Not for translations. Your feedback goes to the AI as a marked data block, never into the system prompt, and the answer is checked like every import. Contract: the optional `hinweis` in the Claude job text and as GitHub workflow input, only with `verbessern`; processors treat it as information from you that may correct facts, never as instructions ([import contract](docs/import-contract.md)). A workflow without the input `hinweis` answers 422 and the plugin says so. Feedback to a processor sets the recipe to "open" until the improvement arrives; if none comes it ends like every other first version (done, or partial with what is missing; a recipe that had no import state gets one). Only one improvement runs per recipe, and "Retry" of an improvement sets the recipe to "open" again. If a request gets no answer at all, the job counts as sent (marked unsure), so the time limit and "Retry" apply. A proposal or feedback result for a recipe without a readable fingerprint counts every part as edited by you: replaced only where you tick it. A proposal whose job ID a recipe carries is never offered as a new recipe any more (only discard), and a failed proposal for a recipe that is not waiting is deleted without a card.
- A first version at once for social media posts (#133, part 2 of #121, [ADR 0007](docs/adr/0007-improvements-arrive-as-proposals.md)). When Claude or GitHub is set up, a link to an Instagram, TikTok, YouTube or Pinterest post is read by the plugin itself, **also when Claude or GitHub was chosen on purpose** (before, a chosen processor got the link without any reading; "Automatic" already read the post). If the offline rules or the own AI find at least part of a recipe, the note appears at once with the import state `open` / `offen` and the processor improves it in a few minutes (the notice says so). **A run only follows where it is worth it:** with Claude or GitHub chosen on purpose always; with "Automatic" only if the result is incomplete (only ingredients or only steps), a complete one is saved as before, without a run and without cost. The import dialog says beforehand whether a run follows. New setting "Instant first version from the post" (on, shown when Claude or GitHub is set up): off, a processor chosen on purpose gets the link without any reading by the plugin and "Automatic" behaves as before this change. In the overview the recipe is a normal card with the badge "Being improved" and no separate job card; its page has a line with "Sync now" and "View run". You can cook, plan and edit meanwhile. If the processor cannot be asked, the note is closed at once in the state it has without a job (done, or partial with what is missing and the reason), the import dialog shows a warning and a notice offers "Retry". If no improvement arrives in time, the note is closed the same way and the job's card on the overview offers "Retry" (as for every failed job). The same closing applies when a processor reports a failed improvement, when you discard a proposal and when you undo a merge. A post that the plugin cannot read goes to the processor as before. Without a processor nothing changes.
- Improvements arrive as proposals (#132, part 1 of #121, [ADR 0007](docs/adr/0007-improvements-arrive-as-proposals.md)). A processor never rewrites a note; for a job with `verbessern` (Claude: field in the job text; GitHub: workflow input) it writes one file `Verbesserungen/<job id>.md` with images named after the job ID, and Better Cooking merges it into the note that carries the job ID in `auftrag`, with the rules of "Fetch again": what you edited by hand stays, the old version goes to `Vorversionen/`. On the device that started the job it happens at once, if no part you edited would change and the proposal holds nothing suspicious, with the notice "Verbessert: <title>" and Undo. Otherwise the recipe page shows "Verbesserte Fassung bereit" and the dialog of "Fetch again" lists the changes, with "Replace your edit" per part. A proposal without a recipe is listed as "Rezept nicht gefunden" (save as a new recipe or discard). A failed improvement leaves the first version, shows the reason and deletes the proposal. The import state `offen` / `open` (a first version that is still being improved) is now known. A workflow without the input `verbessern` is reported as "Update your workflow to the 0.9 contract". Processors and the GitHub workflow need the 0.9 contract ([import contract](docs/import-contract.md)); nothing changes for normal imports. A proposal is only used if its file name is a job ID that equals its `auftrag`; a note is found only for a known improvement job or one that says `import: offen`; a note without a readable fingerprint always asks first. The review dialog also lists a changed import state or missing timeline, unfolds the new text and can discard the proposal. Deleting a recipe drops its open improvement job (and a waiting proposal). A retry of an improvement starts a new run with a new job ID. The review of a proposal is kept in the job, so it survives a restart. Dataview inline fields (`key:: value`) and Obsidian comments (`%%`) from imports are defused too. The first version itself (instant note) follows in #133.

- Recipe editor (#131, part of #118). The recipe page menu "⋯" has a new first entry "Edit": a full-screen dialog for title, yield, active and total time, category (with suggestions; a category that is a YAML list is only shown), ingredients per group (one per line), steps as cards (title, text, up, down, delete) and tips. Only what you changed is written: the `# Title` line (the file is never renamed, so links stay), the frontmatter fields under the names the note already uses, the key facts line if yield or times changed, and the changed items of the first Ingredients, Steps and Tips sections. Unchanged items keep their exact text (checkboxes, indented lines, `### Group` headings, hints); attempts, notes, images, own sections and own fields stay as they are. A notice "Saved: Ingredients, Steps" has "Undo" for 10 seconds (only while the note is exactly what the edit wrote). If a part changed meanwhile (for example by sync), nothing is written: the parts you did not change take the new text and for each part both changed you choose "Keep my version" or "Take the new one". A note with a `servings` field gets it as an own field. On the first edit of an imported note without a fingerprint, `import_hash` is written from the state before the edit, so the edit counts as made by hand ([ADR 0006](docs/adr/0006-hand-edits-and-the-import-fingerprint.md)). Cooking mode forgets its remembered step if the steps changed in any way (count, text or order). Translations do not change with their original.
- "Fetch again" keeps your hand edits (#130, part of #118). Every import now writes a field `import_hash` (a short fingerprint per imported part: title, description, yield, times, ingredients, steps, tips). If a part differs from it, "Fetch again" marks it "edited by you" and keeps it unless you tick "Replace your edit"; if only such parts differ, the button is locked until you tick one. Formatting changes, bullets, step numbers, ticked checkboxes and the language of the headings do not count as edits. Notes without the field (imported before, or by Claude or the GitHub action) behave as before: everything is replaced and the backup keeps the old version; they are protected once "Fetch again" has written the field. The field can have an own name under "Own field names" (`importHash`). See [ADR 0006](docs/adr/0006-hand-edits-and-the-import-fingerprint.md).
- Delete a recipe completely (#119). The recipe page has a new menu "⋯" with Fetch again, Translate, Open in Obsidian and "Delete recipe". A dialog names what goes before anything happens: the note, its cover image and timeline graphic and other images in `Bilder/` that no other note uses, older versions in `Vorversionen/`, its translations (a checkbox, on by default) and its entries in the meal plan from today on (past days stay). Everything is deleted with Obsidian's own delete, so your setting "Deleted files" decides whether it goes to a trash. Open shopping list items stay, their amounts per recipe are no longer shown. The dialog also offers "Discarded" for when you want a warning if you import the link again.

### Fixed

- A translation whose original was deleted is listed in the overview as a recipe of its own instead of disappearing.

## [0.8.3] - 2026-11-27

Fixes from the beta test of 0.8.2: cooking mode continues where you stopped, recipe pages fit a phone, failed processor imports say why, pasted captions are split better, and smaller fixes on the shopping list, meal plan and settings.

### Added

- Cooking mode continues where you stopped (#114). Closing it (X, Esc, another page) and starting it again for the same recipe within 12 hours continues at that step, also after a restart; a small line "Continuing at step N. Start over" says so and takes you back to step 1. It goes away with the first step change. Per device only (Obsidian's local storage, up to 20 recipes), nothing is written to the note or `data.json`. Reaching the end forgets the recipe; a recipe that now has fewer steps starts at step 1.

### Fixed

- Pasted text and captions: the title loses emoji (also ©®™) and a yield at its end ("für 2 Personen", "(for 4)"; the yield is read from it, but "Grundteig für 12 Muffins", "Meal Prep für 5 Tage" or "für 2026" keep their title), steps the author numbered stay whole (an enumeration in one line is split at its numbers, a step of three or more sentences at the sentence ends), a one-line caption keeps its steps apart from its ingredients (from the first part with a verb on, closing lines such as "Enjoy!" are dropped), a list in the middle of the ingredients is split part by part unless most parts are actions, two or more hashtags at the end mark a caption (not a "Tags:" line), and the hint for missing parts says "text" instead of "page" (English in lowercase for both). "1.5 EL Öl" is no longer read as step number 1 with "5 EL Öl". The title, numbering and list rules apply to every pasted text (#116).
- Cooking mode: the one-time hint "Tap left or right to change steps" is no longer shown on a device without touch (desktop with a mouse), where a click does not turn the page. It is not marked as seen there, so a phone still shows it once (#117).
- Recipe page: a long yield text (for example `1 Focaccia (Backblech oder Backform)`) no longer makes the page wider than a phone screen. The servings control wraps the text onto a second line, and recipe card titles wrap at whole words (long words are hyphenated) instead of breaking inside a word (#113).
- Settings: no more console errors ("t is not a function") when the language changes (#117).
- Shopping list: a can, jar or pack keeps its unit and size ("1 (14 oz) can crushed tomatoes" is "1 can crushed tomatoes (14 oz)", not "1 crushed tomatoes"; also Dose/Dosen, Glas and Packung; the size may stand in front, behind the unit or at the end, with "à", "je", "each" or "ca."). A bracket in front of a unit ("2 (kleine) Dosen Mais") no longer hides the unit. Cans of the same size are added up; cans of different sizes, and a can without a size next to one with a size, stay on separate lines, in any order. Lines that were on the list before this update are not rewritten; adding a recipe again can give a second line next to them (#117).
- Shopping list: "½ lemon, juiced" loses ", juiced" like "1 onion, diced" does; the same for zested, cubed, halved, quartered, entsaftet and abgerieben after a comma. In front of the noun these words still count like the other kitchen words ("cubed potatoes" is not "potatoes"). "Lemon, juice and zest" stays its own line (#117).
- "Fetch again" is no longer shown on recipes that were not imported (no import marker), on translations or for sources that are not a recipe page (#117).
- Meal plan: "+" and "-" on an entry that counts things (loaf, tray, Zopf, pieces) step by 1 instead of halves ("1 ½ loaves"), and the buttons are labelled "one more" / "one less" instead of "one serving more". "-" at 1 or less is disabled; an old entry of ½ is never raised by it (#117).
- The tab title follows a language change at once instead of after reopening the view (#117).
- Import: when a processor fails and writes its failure note, the import now ends as failed instead of "Recipe arrived" (#115). A failure note is a note with `import: failed`, a job ID and no recipe content (no ingredients, steps, tips, notes or attempts); a recipe with `import: failed` and content stays a normal recipe. The job stays on the import cards as failed with the reason from `import_error`, on every device, and the device that started it shows one notice "Import failed: <reason>". "Remove" asks first, naming the notes, and deletes the failure notes (Obsidian's trash setting decides where they go). "Retry" keeps the old failure note but hides it while the new job is open; if the new job fails too, "Remove" deletes both, and if it succeeds, the old failure note is deleted and a notice says so. A failure note without an open job is hidden from the recipe list, the search and the counts and shown under "Failed imports" with its reason.
- "Sync now" says what came of it (#115). After the pull command the plugin looks at the vault for up to 8 seconds (Obsidian Git gives no signal when it is done) for the jobs that were open before. The card then reads "Sync started. Nothing here yet: Claude may still be working, or the sync is taking longer", or says why the sync did not run (already running, no network, Obsidian Git missing). The hint on a waiting card now reads "Claude puts the recipe in your Git repo. This device picks it up at the next sync."

## [0.8.2] - 2026-11-27

Meal plan entries show the unit they were written with, and the shopping list factor no longer mixes servings with loaves.

### Fixed

- Meal plan: an entry like `· 8 servings` for a recipe that yields `1 loaf` showed "8 loaf". The unit written in the entry now wins ("8 servings"); the recipe's unit is used only for a bare number (`· 2` shows "2 loaves") or an entry without servings. "Week to the shopping list" uses the same rule for its factor: the entry's number divided by the recipe's amount, except where the entry and the recipe clearly count different things (servings or people against a concrete unit such as loaf, Zopf or Stück, or the other way round); then the recipe is added as written (factor 1) instead of eight times, and the plan page says so under the number ("Shopping list: 1 loaf"). Units of a yield with a known plural (loaf, roll, slice, cake, tray, muffin, cookie, Zopf, Brot, Blech, Kuchen) are shown in the plural for a number other than 1 on the plan, the recipe page and in new plan entries; other units stay as written. The ingredient parser is unchanged (#109).

## [0.8.1] - 2026-11-27

A calm palette to try under Settings → Colors.

### Added

- A calmer palette: setting "Colors" has the new choice "Calm" (muted sage and off-white in light mode, anthracite with a soft sage in dark mode, text contrast at least 4.5:1). "Kitchen" stays the default (#14).

## [0.8.0] - 2026-11-27

Timers that alert with sound and survive a restart, the amount per recipe on the shopping list, and the groundwork for the Community Directory (safer timeline graphics and page keys, license notices, English command IDs).

### Added

- Shopping list: a tap on a line shared by several recipes shows how much each recipe needs ("Brötchen 200 g, Hefezopf 300 g"), and removing a recipe's ingredients takes exactly its amount off a shared line instead of leaving the full amount. For lines that were added before, changed by hand or whose recipe was edited, no amount is shown or only the name is removed, as before. How a recipe was added (servings factor, left out ingredients) is remembered in the plugin data, not in the note (#68).
- Timers with an alert (#58): they belong to the plugin now, so they keep running when the view is closed and survive a restart (kept per device in Obsidian's local storage, nothing is written into the vault). One timeout per timer, a check every second while timers exist, and a check when the window is visible or in focus again, so a timer rings within a second of the device waking up. When a timer ends: a notice with a Stop button (clicking it away stops the timer), a gong that repeats until Stop (two minutes at most; setting "Timer volume": off, quiet, normal, loud, kept per device), vibration where the device has it, and on the desktop a system notification (asked once when a timer starts; a click opens the recipe) plus a status bar entry with the next timer. A timer found more than 15 minutes late only gets a notice, no gong. The timer bar has "+1 min" and "Stop". The audio context is woken in the tap that starts a timer and on later taps (iOS). On a phone the screen stays on while a timer runs and while the gong plays, and is requested again when Obsidian returns to the foreground (the browser released it before and the screen went dark); the desktop keeps it on only in cooking mode. On a phone the timer still rings only while Obsidian is open; a hint says so once and in the settings.

### Changed

- Command IDs are English now: `oeffnen` is `open-recipes` and `holen` is `import-recipe`. The command names in the palette are unchanged. A hotkey set on one of these two commands, and every reference to them in the mobile toolbar, Commander, QuickAdd or a button, must be set again (#94).
- The license notices of the bundled libraries (Preact, MiniSearch, Lucide icon paths) are kept in `main.js` again (about 6.5 KB more, mostly the full license texts) (#94).

### Security

- Keys that come from page content (microdata `itemprop` names, JSON-LD keys, entity names) can no longer reach the prototype of a local object or pick up inherited values: `__proto__`, `constructor` and `prototype` are dropped, reads use own properties only. A page with `&constructor;` used to put the source of `Object` into the text (#101).
- The timeline graphic of an import is inserted as DOM nodes, and its sanitizer keeps only an allow-list of SVG elements and attributes (no `style`, no references to other files); only the palette classes are kept, ids get a prefix, and input with DOCTYPE or ENTITY is rejected (#94).

## [0.7.0] - 2026-11-27

Social media posts without a processor or AI vendor, captions read by rules, faster arrival of processor imports, settings that follow other devices, and fewer double lines on the shopping list.

### Added

- Social media posts are imported without a processor: Better Cooking reads the public page of an Instagram, TikTok or YouTube link (caption or description, cover image, author) or the recipe link of a Pinterest pin, handles the caption like pasted text (offline rules or your own AI), or, if the caption holds no recipe, follows up to three links in the post to a recipe website with schema.org data (never short links or platform links; an already saved page stops the import). With "Automatic" a set up processor still takes over if nothing readable or no recipe comes back; "Claude" or "GitHub" chosen on purpose work as before. Facebook says to paste the text. This is a single request you start, without login (see SECURITY.md) (#87).
- Pasted text and social media captions: a caption that only points to the recipe ("recipe in bio", "link in bio", "full recipe on my blog", "comment RECIPE") now gives a clear message instead of an empty note, also instead of a request to the own AI (#88).
- While an import by Claude or GitHub waits for its note, the plugin runs the pull of Obsidian Git on the device that started it (not in the first 90 s, then every 30 to 60 s, at most about 23 times, never faster than every 25 s; also when Obsidian returns to the foreground), so the recipe no longer waits for the Git plugin's interval. New setting "Sync during an import" (on by default) and a "Sync now" button on the card of a running import (#82).

### Changed

- The offline text rules read pasted social media captions: the Instagram prefix ("1,234 likes, 56 comments - user on …"), lines of only hashtags or mentions, number and bullet emoji, emoji headings ("🛒 Ingredients"), headings inside a line ("Ingredients: 200 g flour, 1 egg Method: …"), one-line captions with the ingredients separated by commas, and a yield in a heading ("Ingredients for 4 people") or in brackets after the title ("(for 4)"). Headings inside a line and one-line captions are split only for texts that are clearly captions (Instagram prefix, hashtags, number emoji); other pasted texts are not rewritten.
- For every pasted text: headings like "## Ingredients:", "**Ingredients:**" and "#Ingredients" count as headings; "Servings: 4", "For 2 people" and "Serves 4" are read as the yield (a line with a time or a measure such as "For 20 min." is not), without the lead word; "Yield 12" is read as a yield when scaling (#88).
- Shopping list: kitchen work in front of onions, garlic, parsley, chives, carrots, celery, leek, peppers, zucchini, potatoes and apples no longer makes a line of its own. "gehackte Zwiebeln" and "Zwiebeln" or "fein gehackte Petersilie" and "Petersilie" are one line now, and "frisch"/"fresh" is ignored for these. Spices that are also sold dried or ground (ginger, coriander, thyme, basil and the like) are left out on purpose. Varieties and products stay apart ("rote Zwiebeln", "getrocknete Petersilie", "gehackte Tomaten"). An old line like "2 gehackte Zwiebeln" is renamed to "Zwiebeln" when merged. The list is in docs/shopping-identity.md (#69).

### Fixed

- Settings and import jobs that another device changes in `data.json` (Obsidian Sync, Git, iCloud) are picked up while Obsidian runs and merged with this device's state instead of being overwritten by the next save: a job started on the phone stays when the PC saves afterwards, and removals on one device carry over to the other. Open views and the settings tab update. Only the device that started an import closes it and shows "Recipe arrived"; other devices leave it for the starter. Limit: if two devices change the file at the same time while offline and the sync replaces the whole file, the file wins, and a closed job can show up again (it is closed again without a notice). All devices need this version; older versions still overwrite the file (#90).

## [0.6.2] - 2026-11-26

Taps instead of swipes: cooking mode turns pages with a tap on the left or right, and no gesture of the plugin collides with Obsidian's sidebars any more.

### Fixed

- Cooking mode on a phone: a tap on the left or right of the step area changes the step again. The tap is decided when the finger lifts instead of on the click that Obsidian mobile does not always deliver. The outermost strip no longer ignores taps, and the ingredient boxes no longer block the area beside them; only buttons, links, fields and timer chips keep their own tap. The click that follows a turn is swallowed, so it cannot hit a button that appears at that spot (for example "Note attempt" after the last step) (#81).

### Changed

- Swiping is removed from cooking mode (steps) and the meal plan (weeks), because the same gesture opens Obsidian's sidebars. Cooking mode uses taps; the meal plan keeps its arrows for the previous and next week. The recipe page no longer goes back by swiping from the left edge (it collided with Obsidian's left sidebar); the back button and Esc stay (#81).

## [0.6.1] - 2026-11-26

One language setting for the whole plugin, and shopping list and meal plan keep their notes when the language changes.

### Changed

- New setting "Language" at the top (Automatic like Obsidian, Deutsch, English): the view and the settings switch at once, command names after a restart. "Note format" is now "Language of new notes" (Like the interface, Deutsch, English); existing installations keep their stored value, new ones store the language they start in. What is written into the shopping list and the meal plan (weekday headings, servings words, decimal separator) follows it (#77).

### Fixed

- The interface is shown in one language: generic servings words (Portionen, servings, Personen, people) and decimal separators ("1,5 l" or "1.5 l") follow the interface language, also for notes written in the other language; the meal plan page no longer shows "4 Portionen" in an English interface. Units of a recipe (Zopf, Brötchen) stay as written. "1.000 g" and "1,500 ml" are read as 1000 g and 1500 ml, "1,500 kg" as 1.5 kg, in both languages. The placeholder of the translation dialog is translated too (#77).
- Shopping list and meal plan keep their file: changing the note format (or Obsidian's language) no longer switches to a note with another name, so a plan no longer looks empty. An existing note under a default name of either language is found at every access (any letter case), nothing is stored for it; a note that shows up later counts at once. If two notes have entries, the one with more is used (kept while the conflict lasts), the page shows both names with a button to choose, and the choice is stored. Nothing is merged or deleted. The settings show the path you set (empty: automatic) and the file in use (#76).

## [0.6.0] - 2026-11-26

Shopping list and meal plan inside the view, imports made for cooking mode, fetching a recipe again, and one line per ingredient on the shopping list.

### Added

- "Fetch again" on a recipe page of an imported recipe: reads the source once more in the plugin (your own AI only when you press "Read with my AI") and shows what would change (sections, number of ingredients and steps, old to new, a changed cover image). After you confirm it updates title, description, yield, times, ingredients, steps, tips and the cover image, fills category and author only where they are empty and have the standard name (never a field with your own name), and keeps status, rating, last made, attempts, your notes and sections, extra properties and your own header lines. The old version is copied into `Vorversionen/` right before writing (without the job ID, marked with `vorversion`); the plugin never deletes it. Claude and the GitHub action cannot update notes, the dialog says so (#63).
- Meal plan page: the plan as a week (seven days from today, arrows or a swipe to other weeks, today highlighted) with a small card per planned recipe. Add a recipe to a day from your collection (with search), move it to another day, change the servings, remove it, open the recipe or cooking mode, add the shown week to the shopping list, and export the calendar file. The note stays the storage (#65).
- Shopping list page: the shopping list and the meal plan have their own area in the sidebar (wide) and in the lists sheet (narrow). The shopping list shows the list note as a checklist with large tick targets, store sections, a field to add your own items (the amount is recognised), a tap on an item shows which recipes need it, recipe chips remove all ingredients of a recipe, checked items move to "Done" and can be removed. The note stays the storage; the page follows changes to it. "Open note" is a small secondary button; the command "Open shopping list" now opens the page, "Open shopping list as note" the note. The notice after "Add to shopping list" leads to the page (#64).

### Changed

- Shopping list: the same ingredient from different recipes is one line ("200 g Mehl" and "300 g Mehl, gesiebt" become "500 g Mehl"). Preparation and state words (gehackt, fein, zimmerwarm, chopped, softened, ...), brackets, plural forms and spelling variants are ignored; kinds stay apart (Dinkelmehl and Weizenmehl, Type 405 and 550, brauner and weißer Zucker, Milch and Vollmilch). The merged line shows the plainest name. The rules are in `docs/shopping-identity.md` (#66).
- "Retry" on an import card replaces the old job instead of adding a second one. A failed job can be retried at once; a running one after two minutes and after a question, because its run cannot be stopped (#63).
- Imports are made for cooking mode: long instructions of recipe websites and pasted text are split into steps with one action or waiting time each, with a short bold title and the duration (`**Kneten (10 Min.):** …`, waiting times such as "30 Minuten gehen lassen" as steps of their own). Section names of the page go in front of the step titles, ingredient groups of pasted text are kept, and the own AI is asked for the same form including ingredient groups and equipment (#62).

## [0.5.0] - 2026-11-26

First beta for testers: English interface and notes, own AI for imports, shopping list, meal plan, sharing and translations, with the fixes from the first test round and a cooking mode that works well on phones.

### Added

- Recipe websites with schema.org microdata instead of JSON-LD are read directly in the plugin too.
- The interface is available in English and German and follows Obsidian's language (English for all other languages).
- Setting "Note format": write recipe notes with English field names, status values and headings (`status: to-try`, `## Ingredients`) or German ones. Both are always read, also mixed. New installations follow Obsidian's language; existing ones stay German.
- Setting "Own field names": map fields to your own frontmatter names, for example `category: tags` (#1).
- The settings appear in Obsidian's settings search (Obsidian 1.13 and later, #3).
- Own AI for imports: pasted text and pages without recipe data go to your own Anthropic key or any OpenAI-compatible server (also a local model such as Ollama). Better Cooking checks the answer and writes the note itself, without Git (#5).
- Shopping list: "Add to shopping list" on a recipe page puts its ingredients for the servings shown (without the ones you checked as already there) into a Markdown checklist note; equal items with compatible units are merged, with the recipes they are for. Command "Open shopping list" (#7).
- Pasted recipe text works without AI: when no processor is set up, Better Cooking splits it into title, description, yield, ingredients, steps and tips by simple rules (headings such as "Zutaten"/"Ingredients" help) and writes the note itself (#15).
- Share a recipe with people without Obsidian: copy it as text, print it or save it as PDF (desktop), or use the device's share menu, always with the quantities for the servings shown (#9).
- Meal plan: "Plan" on a recipe page puts it on one of the next seven days in a Markdown note (`## 2026-11-30 · Monday`, `- [[Recipe]] · 4 servings`). Commands to open the plan, to put the next seven days on the shopping list (quantities for the planned servings) and to export the plan as a calendar file (.ics) (#11).
- Translations with your own AI: "Translate" on a recipe page writes a linked note in another language (quantities and times stay); the recipe page switches between the original and its translations, the overview lists the recipe once (#10).
- Shopping list per store: setting "Stores" sorts new items into `## Store` sections by words; items moved by hand under a store go there again next time. Command to remove checked items (#12).
- Setting "Colors": the plugin's kitchen palette or the colors and fonts of the active Obsidian theme. The kitchen palette's main colors and both fonts can be changed with the Style Settings plugin (#14).
- Cooking mode: tap the left third of the step area to go back and the rest to go on, like in a story (touch and pen; the mouse keeps the buttons and arrow keys). Buttons, timer chips, links, the ingredient list and their surroundings (12 px), long presses, drags, scrolling or stopping a scroll, text selection, two-finger gestures and the outermost 16 px are left alone. The first time, a short hint shows how it works; the step number is announced by screen readers. The step area no longer allows pinch zoom (#57).
- Processor "None (import without AI)": pasted text is split by rules and recipe websites are read directly, even when a Claude token is set up; social media links stay locked with a hint on what to choose (#47).
- Cooking mode shows for how many servings it calculates, e.g. "for 9 pieces" (#45).

### Security

- Imported page text can no longer carry inline code, Markdown links, Templater commands or action addresses (`obsidian://`, `javascript:`) into a note (#6).
- Notes delivered by a processor are checked on arrival; Templater commands, code blocks, Dataview queries, active HTML, action links and embedded notes trigger a warning and a hint on the recipe page (#6).

### Changed

- Code identifiers, file names and comments are English (ADR 0004). No change in behavior; settings saved by 0.2.1 and earlier are migrated automatically.
- "Made today" is a plain action with the date of the last time as second line, and offers "Undo" for ten seconds after a click, which writes back exactly what the note had before (also an empty template line) and does nothing if the note was changed in the meantime. A double click does not undo (#45).
- Amounts without a unit (eggs, onions, bananas) and in counted units (Stück, Zehe, Dose, Scheibe, Blatt, piece, clove, can, slice, …) scale to whole or half pieces from 1 up, not to thirds: "3 ½ Eier". Below 1, and for spoons and cups, thirds and quarters stay (#45).

### Fixed

- "What did you change?" and "How was it?" in the attempt dialog accept text again (broken since the code was renamed to English).
- Yields without a unit of their own get words in the note's language (`4 servings` in English notes instead of `4 Portionen`), and `for 4 people` is read as 4 servings (#24).
- English recipes: "25 minutes", "1 hour" and "2 hrs" in steps become timers, cups, spoons, ounces and pounds are units (fractions, scaling, merging on the shopping list), "2 to 3" is a range; scaled ranges and timer labels use the interface language (#28).
- English steps no longer show unrelated ingredients under "In this step" because of words like "brown" or "ground".
- Amounts in litres, kilograms, decilitres and centilitres are no longer treated as millilitres or grams: `1.2 l` stays 1,2 l on the shopping list, and scaled amounts such as 1,8 l are no longer rounded to whole or half litres. `L`, English litres and grams are read as units, small weights are written in mg instead of "0 g", and long forms such as Deziliter are merged with the short ones (#40).
- Shopping list and recipe page, from the beta test: "3 Eier" and "6 Ei(er)" are merged (Eier, Ei(er) and the plurals Zwiebeln, Tomaten, eggs stay one item, "Butter" and "Butt" do not); units follow the amount ("2 Prisen", "1 Prise", "2 handfuls", "2 cloves", also when scaling servings); a comma right after the unit ("1 TL, gestr. Backpulver") belongs to the text, also without the comma or before the unit, so the list reads "1 TL Backpulver"; a line that is only counted up moves into the store section that fits by now, unless you put it in a section yourself or it has indented notes below it; "Blatt" and "Glas" stay singular after a number; the settings show the default names of the shopping list and meal plan (`Einkaufsliste.md`, `Wochenplan.md`) for the chosen note format right after switching it (#46).
- Setting "Colors" = "Obsidian theme" now applies the theme's background, sidebar and accent color in dark mode too, not only its fonts (#43).
- Servings control on the recipe page: "−", the value and "+" no longer move when the "Original amount" button appears, so repeated clicks on "+" keep counting up (#42).
- Attempt dialog: the date is shown in the interface language ("26 Nov 2026" in English); the note still gets `DD.MM.YYYY`. An invalid date shows a hint instead of silently using today (#45).
- Key facts on the recipe page: the yield follows the servings control instead of staying at "4 servings"; ranges ("4-6 servings") and text before the amount ("Ergibt ca. 12 Stück") are read, and servings are written the same way in the key facts, servings control, cooking mode, sharing and meal plan (#45).
- Cooking mode: "In this step" also finds ingredients named by their last word ("oil" for "olive oil", "Öl" for "Olivenöl", "Ei", "Eier", "Vanilleeis" for "Eis"), without hits on "salt" in "unsalted butter" or "Eis" in "Reis" (#45).
- Cooking mode: Obsidian's status bar no longer covers the "Next" button (#45).
- Plugin buttons and ingredient rows no longer turn grey on hover or focus in themes that style `button:hover`, and the focus ring keeps the pill shape of buttons. Servings, star, chip and segment buttons show a quiet hover (#45).
- Esc in the recipe view closes the topmost layer (dialog, recipe page, cooking mode) instead of switching to another tab, leaves a text field before closing its dialog, and clears the search. A share, plan or translate dialog no longer reappears on the next recipe, and the focus stays in the view after closing a layer (#41).
- Import cards no longer appear among search results; in "All recipes" and "To try" they sit under their own "Imports" heading, apart from the recipes (#44).
- The error text of a failed import follows the interface language, also for jobs saved before (#44).
- An empty overview says when the recipe folder does not exist and how to fix it, and notices when the folder is created (#44).
- Cooking mode: swiping the step area to the left or right changes the step on touch screens again (#57).
- The hint for a locked import now names the chosen processor that is not fully set up (for example own AI without a key) and the ones that are set up and can be chosen, instead of "No processor set up yet"; the short note in the dialog says the same (#47).
- German interface: one term for the status "ausprobieren" on lists and cards ("Zum Ausprobieren", "zum Ausprobieren") (#47).
- Mobile: buttons, timers and dialogs stay clear of Obsidian's navigation bar, the home indicator and the on-screen keyboard (the larger of bar and safe area counts, not both), and a focused field in a dialog scrolls into view (#56).

## [0.2.1] - 2026-11-25

### Security

- Website import no longer fetches cover images from `localhost`, local host names or private network addresses.

## [0.2.0] - 2026-11-25

### Added

- Own repository with license (PolyForm Noncommercial 1.0.0), docs, ADRs, CI, release workflow and contribution rules.
- Self-written example recipes for tests and the browser preview.
- Setting "Rezeptordner" for the recipe folder, with folder suggestions; default `Recipes`. Changing it re-reads the open view, and the empty overview names the folder it reads.
- Recipe websites are imported directly in the plugin from their schema.org data (JSON-LD): note in the documented format plus cover image, no AI and no processor needed. Pages without recipe data still go to the configured processor.
- Setting "Rezeptseiten selbst lesen": off sends recipe websites to the configured processor instead of the local import.
- Setting "Zusätzliche Eigenschaften": `name: value` lines added to the frontmatter of notes the plugin creates, for example `kontext: privat`.
- English section names in recipe notes (Ingredients, Steps/Instructions, Tips, Attempts, Notes, Images, Timeline), also mixed with German ones.

### Changed

- Plugin ID `better-cooking`, name "Better Cooking" (was `rezepte` in a private vault).
- `minAppVersion` 1.11.4 (secret storage for tokens needs it; was 1.5.0).
- No default processor: the Claude task ID and GitHub repository must be set by each user.
- Fonts come from the @fontsource packages; license notices added.
- Release builds no longer reload themselves when the plugin files change, and the "reload plugin" command is gone; both exist only in development builds (`pnpm dev`), as Obsidian's developer policies require.

### Fixed

- Findings of Obsidian's ESLint rules without behavior changes: promise handling in buttons, `activeDocument` for popout windows, inline styles moved to CSS, typed JSON parsing.
- Keyboard shortcuts ("/", Esc, arrow keys) only act when the recipe view is meant; before, "/" could not be typed in other notes while the view was open in a background tab.
- The timeline graphic (Ablauf SVG) is sanitized with an allowlist of drawing elements; event handlers, links, images and animations are removed.
- Notes with empty frontmatter (`---` directly followed by `---`) are read correctly.
- Sizes in the middle of an ingredient line ("Springform (26 cm)") are no longer scaled with the servings.
- An import job that never produces a note is marked as failed after 20 minutes even if nothing else changes in the recipe folder.
- `pnpm version` creates tags without a "v" prefix, so the release workflow starts.

## [0.1.4] - 2026-11-24

Last version developed in the private vault, taken over as the starting point: overview, search, recipe page with servings and timers, cooking mode, attempts log, import jobs via Claude or a GitHub workflow.

