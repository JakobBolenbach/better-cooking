# Better Cooking

Browse, search and cook your recipe notes in [Obsidian](https://obsidian.md): a card overview, instant search, a recipe page with a servings calculator, a step-by-step cooking mode with timers, and import from a link.

> **Status: 1.0.** Everything listed under Features works and is used daily. The note format is stable; any change is announced in the [changelog](CHANGELOG.md). The recipe folder is configurable, the note format is documented in [docs/recipe-format.md](docs/recipe-format.md), and the interface is available in English and German, following Obsidian's language.

<p>
  <img src="docs/images/overview.webp" alt="Overview with recipe cards, a sidebar with lists and categories, and links to the shopping list and the meal plan" width="100%">
</p>
<p>
  <img src="docs/images/recipe-dark.webp" alt="Recipe page in dark mode with cooking times, servings, ingredients and steps with timer buttons" width="72%">
  <img src="docs/images/cooking-phone.webp" alt="Cooking mode on a phone: one step per screen with a running timer" width="26%">
</p>
<p>
  <img src="docs/images/plan.webp" alt="Meal plan page with recipes planned for the days of the week" width="72%">
  <img src="docs/images/shopping-phone.webp" alt="Shopping list on a phone with an opened line that shows how much each recipe needs" width="26%">
</p>
<p>
  <img src="docs/images/editor.webp" alt="Recipe editor on the desktop with fields for title, yield, times, category and one ingredient per line" width="100%">
</p>
<p>
  <img src="docs/images/delete.webp" alt="Dialog Delete recipe? that lists the note, older versions and meal plan entries that will be removed, with the option to set the recipe to Discarded instead" width="49%">
  <img src="docs/images/feedback.webp" alt="Dialog Fetch again with feedback with a text field What is wrong? and the button Read again with my AI" width="49%">
</p>

**Documentation:** [User guide](docs/user-guide.md) (install, import, cooking mode, shopping list, settings, troubleshooting) · [Developer guide](docs/developer-guide.md) · [Roadmap](docs/roadmap.md)

## Features

- **Overview:** recipe cards with photo, time, category, status and rating; lists for tried and tested, to try, recently cooked, by category.
- **Search:** instant, offline full-text search with prefix matching, typo tolerance, German normalization (ä = ae) and compound words (`mehl` finds `Dinkelmehl`).
- **Recipe page:** servings calculator with sensible rounding, checkable ingredients, timeline graphic, numbered steps where every duration is a timer button, tips, attempts log, photos, and how the recipe was read (without AI, with your AI, or by Claude or GitHub).
- **Cooking mode:** one step per screen in large type, the ingredients of that step (written into the note by your AI, by Claude or by hand, or guessed from the step's words), on touch screens tap the left or right side to change the step, screen stays on, multiple timers that keep running outside the cooking mode and after a restart (see below).
- **Shopping list:** add a recipe's ingredients for the servings you need; equal items are merged (500 g + 1 kg flour = 1.5 kg) into a plain Markdown checklist that works without the plugin. New items are sorted into sections per store (setting "Stores"), and a tap on a line shared by several recipes shows how much each one needs (removing a recipe takes exactly its amount off).
- **What can I cook?:** type what you have at home and see which of your recipes fit, what is missing for each, and put the missing items on the shopping list. Write or dictate what you have in your own words ("I still have some tomatoes, half a pack of spaghetti and cream"); without AI it is read on your device, with your own AI only when you click **Read with my AI**.
- **Meal plan:** a page with the days of the week; plan recipes with their servings, move or remove them, start cooking from a day, put the whole week on the shopping list, export it as a calendar file. The plan is a Markdown note.
- **Your corrections:** edit a recipe in a form (hand edits survive "Fetch again"), delete a recipe with everything that belongs to it after a dialog lists what goes, or say what is wrong and fetch it again with that hint. A social media post shows up at once as a first version that Claude or GitHub can improve.
- **Share:** copy a recipe as text, print it or save it as PDF, scaled to the servings you need.
- **Track your cooking:** status, star rating, "made today" and an attempts log, written to the note's frontmatter.
- **Import:** paste a link to a recipe website and Better Cooking reads its recipe data itself (schema.org, no AI). Pasted text is split up by simple rules without AI (always with the processor "None (import without AI)"), or goes, like pages without recipe data, to your own AI (Anthropic or any OpenAI-compatible server, also a local model), social media posts (Instagram, TikTok, YouTube, Pinterest) are read by the plugin itself from their public page and then handled like pasted text, or like the recipe website they link to; only recipes that exist only in a video, and Facebook (login needed), need pasting or a processor you set up yourself. Duplicate sources are detected before anything is sent.
- **Timers:** several at once, with a repeating gong and a notice when one ends (see Timers below).
- **Colors:** light and dark, three palettes under Settings → Colors: Better Cooking (default, adjustable with the [Style Settings](https://github.com/mgmeyers/obsidian-style-settings) plugin), Calm, or the colors and fonts of your Obsidian theme (Obsidian). Works on desktop and mobile.

## Timers

A timer button in a step starts a timer. Timers keep running when you close the view, show in the status bar on the desktop, and ring with a gong that repeats until you tap Stop. Choose the volume under "Timer volume" in the settings. On the desktop Better Cooking asks once for permission to show a system notification when a timer ends; a click on it opens the recipe.

On a phone the timer rings only while Obsidian is open: plugins cannot send notifications there, and the phone stops the app when the screen is locked. Better Cooking keeps the screen on while a timer runs (on a phone).

## Installation

In Obsidian open Settings → Community plugins → Browse, search for **Better Cooking**, then Install and Enable. Updates come through Obsidian.

Beta testers install it with BRAT and get beta versions automatically: [docs/beta-testing.md](docs/beta-testing.md). Or install a release manually:

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/JakobBolenbach/better-cooking/releases/latest).
2. Copy them to `<your vault>/.obsidian/plugins/better-cooking/`.
3. Reload Obsidian and enable **Better Cooking** under Settings → Community plugins.

Requires Obsidian 1.11.4 or later.

First steps and everything else: [user guide](docs/user-guide.md).

## Recipe notes

Better Cooking reads Markdown notes with a fixed structure (frontmatter plus sections such as `## Ingredients` and `## Steps`). The recipe folder is configurable; notes can be written with English or German field names and headings, single fields can be mapped to your own names, and both languages are always read. The format is described in [docs/recipe-format.md](docs/recipe-format.md).

## Language

Two settings, at the top of the settings page:

- **Language** (Automatic like Obsidian, Deutsch, English): the language of the view and the settings. It takes effect at once; the names of the commands change after you restart Obsidian.
- **Language of new notes** (Like the interface (may differ per device), Deutsch, English; a new installation starts with the language it runs in): the language of what Better Cooking writes into notes: field names, status values and headings of recipe notes, and the headings, weekdays and amounts of the shopping list and the meal plan. Both languages are always read, also mixed.

What you see follows the interface language: the generic words for servings ("Portionen", "servings", "Personen", "people") and the decimal separator ("1,5 l" or "1.5 l"), also for notes written in the other language. Units that belong to a recipe ("Zopf", "Brötchen") and the text of your notes stay as written.

The shopping list and the meal plan keep their file: once a note exists, changing a language never switches to another file. The settings show the file in use; to rename it, change the path there.

## Network use, accounts and privacy

Better Cooking works fully offline. It only uses the network after an action from you (import, fetch again, translate, recipe ideas), and only with services you configure; in addition, optional pulls through Obsidian Git while an import you started waits:

- **Recipe website:** loads the page you pasted and its cover image (only from public addresses).
- **Social media post (Instagram, TikTok, YouTube, Pinterest):** loads the public page of the one link you pasted, without login, like a browser would (Instagram only answers a mobile browser, so that request says so), and, if the caption holds no recipe, up to three recipe websites the post links to (never short links). The platforms' terms of use forbid automated collection; this is a single request that you start, and it can stop working when a platform changes its pages (then paste the text). Better Cooking does not read Facebook.
- **Video reading of a processor (ADR 0011):** the routine of a processor (Claude) may download the video of a post you send, through Apify, and let an AI watch it: Gemini if you set a Gemini key in the routine's environment (then Google's terms apply, on the free tier Google may use the data to improve its products), otherwise Claude looks at frames. Faces and voices in the video go along. This is a part of the routine, not of the plugin: the plugin itself sends nothing new and never downloads a video. The plugin explains the setup in Settings, "AI and import", "How video reading works".
- **Improvements of a processor (0.9):** with Claude or GitHub a social media import first writes a note by itself and then asks the processor for a better version. With Claude or GitHub set up, every first version from a post is improved afterwards, also with "Automatic" and also when the first version looks complete (a run that can use up quota or cost money). A processor chosen on purpose therefore also reads the post itself (setting "Instant first version from the post", on by default; off: the processor gets the link as before). If the request fails, the recipe page says so with a "Retry" button. A recipe that was read without the processor offers "Improve with Claude" (or GitHub) in the "⋯" menu: that sends one improvement run without a hint, only on your click. The processor only adds a file in `Verbesserungen/`; Better Cooking merges it into the note without touching what you edited by hand. Nothing else is loaded or sent by this.
- **Fetch again:** loads the page (and cover image) of a saved recipe's source again to show what changed; nothing is written before you confirm. The own AI is used only if you ask for it.
- **Translate with your own AI:** sends the whole recipe to the AI provider you configured, to write a translated note. Nothing is sent without your click.
- **What can I cook? with your own AI:** the button **Read with my AI** sends the text you typed or dictated on that page to the AI you configured, to read the ingredients out of it. Only on your click; the text goes as untrusted material, the answer is only a list of names that is matched against your recipes and is never run or followed. Without the click, and without an own AI, the text never leaves your device. **Suggest recipes**, **More suggestions** and **Save as recipe** (section "Ideas from your AI") send the ingredients shown as chips, the language of your notes and the titles of ideas already given, or one idea's title, description and ingredients, to the same AI, only on your click (and, for a saved idea, the picture request below); the answers are only data (ideas as short plain text, one recipe as a note you can read and edit), never run or followed.
- **Pictures for recipes saved from AI ideas (ADR 0013):** only on your click on **Save as recipe**, in this order. (1) If your AI provider can make pictures (OpenAI at `https://api.openai.com/v1/images/generations`, Google Gemini at `https://generativelanguage.googleapis.com/v1beta/openai/images/generations`; no other preset), the dish's title and description go to that endpoint with the same key, at the same time as the recipe request. This costs money (about 1 to 4 cents on OpenAI, about 4 on Gemini with a paid key), so Better Cooking asks once before the first picture and remembers your answer; the setting **Pictures from your AI** changes it. (2) Otherwise, or if that fails, one English search term (such as "tomato soup", written by your AI) goes to Openverse (`https://api.openverse.org`, no account, run by the WordPress project) to find a photo under a licence that allows reuse (CC0, public domain, CC BY, CC BY-SA); the chosen photo is then downloaded from the public address Openverse names (a photo host such as Flickr or Wikimedia, which then sees your device's address; for a large original or one of unknown size, the smaller picture at Openverse itself), and its author, licence and source link are written under the picture in the note. The setting **Look for a free photo** turns this off. (3) Otherwise a drawing that ships with the plugin is used. No photos from recipe websites, no Unsplash or Pexels. Picture bytes are checked to be a real JPEG, PNG, WebP or GIF before they are saved.
- **Prices from Aldi Nord (ADR 0012, in development, no button yet):** the code to read offers and regular prices of Aldi Nord is part of the plugin, but nothing starts it yet; the button that does comes in a later release, and this entry will then say what it does at your click. When it does, it will request only pages of `www.aldi-nord.de` (the pages `/angebote.html` and `/angebote-vorschau.html`, the products sitemap `/sitemaps/.aldi-nord-sitemap-products.xml` and product pages `/produkt/<name>-<number>.html` of items on your shopping list), one at a time with at least one second between requests, as a plain request with Obsidian's own User-Agent and no cookies of ours (checked on desktop only; the check on mobile is still pending). Redirects are followed by Obsidian itself, and the plugin cannot see or check where they lead, so "only pages of `www.aldi-nord.de`" holds for the addresses the plugin requests, not for a redirect target. Nothing personal is sent: no postcode, no store, no list item (the addresses of product pages come from the site's own sitemap, so which products you look for is visible only through which pages are read). The pages are 0.1 to 2 MB each, the offers about 3.5 MB together. Only facts (name, brand, price, pack size, days) are kept, no pictures; the page text is treated as untrusted. A refusal or a changed page is shown as not available and is never retried with other headers.
- **Prices from Penny (ADR 0012, in development, no button yet):** the code to find Penny stores and to read their weekly offers is part of the plugin, but nothing starts it yet; the buttons that do come in a later release, and this entry will then say what each does at your click. When they do, they will request only pages of `www.penny.de`, one at a time with at least one second between requests, as a plain request with Obsidian's own User-Agent and no cookies. **Find stores** downloads Penny's list of all its stores (`/.rest/market`, about 4 MB, once per search) and looks for yours on your device; your postcode or town is **not sent**, and the list is not stored. Reading the offers requests the offers page of your store's selling region and week (`/angebote/<year-week>/<region>`, 0.5 to 1 MB), the page's own data for the categories (first those that have offers only with the Penny app, then the others, for the earlier prices) (`/.rest/offers/by-category/<week>/<category>?region=<region>`, about 20 to 80 kB each), and next week's page once it is published (a full run is about 18 requests: the page, the data of up to 15 categories, next week's page; a test run through Obsidian's own request function on 02.12.2026 with 14 requests downloaded 4.8 MB in all, the store list included, and the data of the categories without app offers adds about 0.4 MB). What Penny sees is the selling region of your store (a code such as `12A-03-45`, shared by many stores) and the week; it does not see your postcode, your store's id or your shopping list. Only facts (name, price, price with the app, pack size, days) are kept, no pictures; the page text is treated as untrusted. A refusal or a changed page is shown as not available and is never retried with other headers. Penny's robots.txt allows all pages (`User-agent: * / Allow: /`) and the site has no terms of use that forbid automated reading (checked on 02.12.2026; it is the same grey area as for Aldi Nord, see ADR 0012).
- **Prices from Globus (ADR 0012, in development, no button yet):** the code to read the offers, regular prices and store list of Globus is part of the plugin, but nothing starts it yet; the button that does comes in a later release, and this entry will then say what it does at your click. When it does, it will request only pages of `www.globus.de` and `produkte.globus.de`, one at a time with at least one second between requests, as a plain request with Obsidian's own User-Agent and no cookies. **Find stores** reads two pages, `www.globus.de/maerkte.php` and `produkte.globus.de/netformic/markets/list` (the sixty stores of the site, 0.5 MB together); your postcode or town is not sent, the stores are filtered on your device. **Offers** read the flyer file of your chosen store, `www.globus.de/faltblatt_online/aktuelle_woche/<store code>/pageitems.json` (about 1 MB); what is sent is the store code of the store you chose. **Regular prices** make one request per item on your shopping list, `produkte.globus.de/<store>/suggest?search=<item>` (about 30 kB each): the search words are the name of the list item without bracketed text, together with the store you chose, so Globus sees which items you look for. If the offers of the same store were not just read, the flyer file of the store (see Offers) is read once more, to tell an offer price of the day from a regular price. Only facts (name, price, pack size, unit price, days) are kept, no pictures; the page text is treated as untrusted. A refusal or a changed page is shown as not available and is never retried with other headers.
- **First-start guide:** loads nothing itself. The only request it can cause is the connection test above, when you press its button; its links (user guide, where to get a key) open your browser only when you click them, and the example recipe is written locally from text that ships with the plugin.
- **Own AI:** sends pasted text, the text of a page without recipe data, or (on **Suggest recipes** / **Save as recipe**, see above) your ingredients and one recipe idea to the AI you configured (Anthropic API, or an OpenAI-compatible address such as a local Ollama). The AI extracts the recipe (for an idea you save, it writes one, and the note is marked "Suggested by your AI"); Better Cooking checks the answer and writes the note itself. The settings offer presets; a preset only fills in the address and a model, and the request goes to **exactly one** of these addresses, the one in your settings (a preset's address is never contacted just because it is listed). Addresses a preset can fill in: `https://api.openai.com/v1` (OpenAI), `https://api.anthropic.com` (Anthropic), `https://generativelanguage.googleapis.com/v1beta/openai` (Google Gemini), `https://api.mistral.ai/v1` (Mistral), `https://openrouter.ai/api/v1` (OpenRouter), `https://api.groq.com/openai/v1` (Groq), `https://api.cohere.ai/compatibility/v1` (Cohere), `http://localhost:11434/v1` (Ollama on your own device) and `http://localhost:1234/v1` (LM Studio on your own device), or any address you type under "Other". The saved key is sent only to the origin (scheme, host and port) it was saved for, remembered on this device only; after you switch the provider you enter the key for the new one. A key saved by an older version is bound silently to the address in your settings only if you have not chosen a provider yet and the key does not look like another provider's (`sk-ant-`, `gsk_`, `AIza`, `sk-or-`); otherwise the settings ask you to confirm it first. Obsidian's secret storage appears to be shared by all your vaults, so a second vault asks the same way. The links "Where to get a key" next to a preset are only opened when you click them (they open your browser, Better Cooking does not load them).
- **Test connection (own AI):** a button in the settings and in the first-start guide that sends one tiny request ("connection test", no recipe and no personal data) to the address in your settings (in the guide: to the provider you picked there, before anything is saved), only when you click it, to tell you whether address, key and model work.
- **Claude (Anthropic):** sends the link or text to your own scheduled task through Anthropic's API. Needs your own Anthropic account and token.
- **GitHub:** starts a workflow in your own repository through the GitHub API. Needs your own GitHub token.
- **Obsidian Git (optional):** if the community plugin Obsidian Git is installed, Better Cooking runs its pull command while an import by Claude or GitHub that **this device** started waits for its note, so the recipe appears without waiting for Obsidian Git's interval. It starts 90 seconds after the import, repeats every 30 to 60 seconds until the note has arrived (at most about 23 times, never twice within 25 seconds) and when Obsidian returns to the foreground, and only while the device is online. The "Pull now" button on an import card runs the pull on request, also with the setting off, and then waits up to a minute for the note; without Obsidian Git the card says that the recipe comes with your own sync. Obsidian has no public API to run another plugin's command, so this uses Obsidian's internal command registry (`app.commands`), which can change without notice; if it is gone, nothing happens. No other command of another plugin is ever run. The setting "Sync during an import" turns off the automatic pulls (not the button); it applies to all devices of the vault.

**Accounts and costs:** the core features need no account and no payment. Claude (Anthropic API, and Apify through your routine), the GitHub Actions of your workflow and your own AI provider are optional paid services that can cost money or use up quota; Better Cooking only calls them after you start an import, an improvement, a translation or a recipe suggestion, with your own token or key.

**Vault and clipboard:** Better Cooking lists the notes of your vault through Obsidian's file index (it does not read all of them). It does that to find the recipe notes in your recipe folder, the shopping list and the meal plan, to check an import against recipes you already have (duplicates) and improvements waiting in `Verbesserungen/`, and, before a recipe is deleted, to show which other notes and canvases still link to it. Paths and the links Obsidian already knows stay on your device and only the notes it needs are read. The clipboard is only written to, on your click: "Copy as text" in the share dialog. Better Cooking never reads the clipboard; text you want to import is pasted by you into its own field.

Keys and tokens are stored in Obsidian's secret storage (the device keychain), never in the vault or in `data.json`. There is no telemetry and no tracking. Details of what a processor receives and must return: [docs/import-contract.md](docs/import-contract.md).

## License

Copyright (c) 2026 Jakob Bolenbach. Better Cooking is free and open source software under the [GNU Affero General Public License v3.0 or later](LICENSE) (AGPL-3.0-or-later). It applies from the next release, and on `main` from this change on.

- You may use and change it, also for business purposes.
- If you pass it on, changed or not, you may only do so under the AGPL, with the license text, the copyright notice and the source code for the recipients.
- If you offer a changed version to users over a network (for example as a web app), you must offer those users the source code of that version (section 13 of the AGPL).
- If you do not want that, you can get a **commercial license** from Jakob Bolenbach on request: open an issue with the label [`commercial-license`](https://github.com/JakobBolenbach/better-cooking/issues?q=label%3Acommercial-license) (no private data in it, he answers there).

This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for more details.

Versions up to 1.0.0 were released under the PolyForm Noncommercial License 1.0.0. The reasoning for the change is recorded in [ADR 0010](docs/adr/0010-agpl-with-a-commercial-license-option.md). Third-party components and their licenses: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Contributing

Bug reports and ideas are welcome as [issues](https://github.com/JakobBolenbach/better-cooking/issues). Code contributions need a contributor license agreement first, see [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: [SECURITY.md](SECURITY.md).

## Development

Requires Node.js 22 and pnpm 10.

```sh
pnpm install
pnpm check      # format, lint (Obsidian's rules), typecheck, tests
pnpm build      # styles.css + main.js
pnpm preview    # then open dev/preview.html in a browser, no Obsidian needed
pnpm dev        # watch build; in Obsidian, this build reloads itself after each rebuild
```

Architecture: [docs/architecture.md](docs/architecture.md). Decisions: [docs/adr/](docs/adr/). Changes: [CHANGELOG.md](CHANGELOG.md).
