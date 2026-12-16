# Roadmap

An overview of where Better Cooking stands and what may come. Versions map to [milestones](https://github.com/JakobBolenbach/better-cooking/milestones); details live in the linked issues and in the [changelog](../CHANGELOG.md). Order and scope can change; nothing under "After 1.0" is a promise.

## Released

Up to 0.9.x beta releases through BRAT; since 1.0 listed in the Obsidian Community Directory (29.11.2026).

| Version            | Theme                 | What it brought                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **0.5**            | Any vault             | Recipe folder, English or German notes and interface, website import without AI, own AI (Anthropic, OpenAI-compatible or local), shopping list with stores, meal plan with calendar export, sharing and PDF, translations, theme colors.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **0.6**            | Pages and fetch again | Fetch a recipe again, imports made for cooking mode, shopping list and meal plan as pages in the view, the same ingredient from several recipes as one line, one language setting, taps instead of swipes in cooking mode.                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **0.7**            | No AI vendor needed   | Social media posts without a processor ([ADR 0005](adr/0005-imports-without-an-ai-vendor.md)), offline rules for captions, faster arrival of processor imports (Obsidian Git pull while a job waits), `data.json` changes from other devices merged.                                                                                                                                                                                                                                                                                                                                                                                                               |
| **0.8**            | Timers and listing    | Timers that alert with sound and survive a restart, amount per recipe on the shopping list, safer graphics and page keys, license notices, English command IDs; cooking mode continues at the last step, recipe pages fit a phone.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **0.9**            | Your corrections      | Edit a recipe by hand (hand edits survive "Fetch again", [ADR 0006](adr/0006-hand-edits-and-the-import-fingerprint.md)), delete a recipe completely, feedback and fetch again with it, an instant first version of a social post that the processor improves later ([ADR 0007](adr/0007-improvements-arrive-as-proposals.md)).                                                                                                                                                                                                                                                                                                                                     |
| **0.9.1 to 0.9.3** | Device tests          | Fixes from device tests, timers as a movable bubble, explicit ingredients per step ([ADR 0009](adr/0009-ingredients-per-step.md)) with much better guessing for older notes, how a recipe was read ([ADR 0008](adr/0008-record-how-a-recipe-was-read.md)), an honest "Pull now" button.                                                                                                                                                                                                                                                                                                                                                                            |
| **1.0 to 1.0.4**   | Community Directory   | Listed in the Obsidian Community Directory (29.11.2026): clear review dialog for improvements, undo after every apply, AGPL-3.0-or-later with a commercial license option ([ADR 0010](adr/0010-agpl-with-a-commercial-license-option.md)), release files with build provenance, findings of the directory scan cleaned up.                                                                                                                                                                                                                                                                                                                                         |
| **1.1**            | First start           | A setup guide for the first start, presets and a connection test for your own AI, what is new after an update, betas only for testers (`manifest-beta.json`), improvement proposals that never apply without a click.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **1.3**            | Receipts and design   | Receipts of any chain with a purchase history, pictures and screenshots read by your own AI (also Ctrl+V and a drop from the file explorer), "What can I cook?" with ideas from your AI, settings in the view, shopping list by category, pictures for recipes saved from AI ideas, assumptions marked on steps, loyalty cards with QR codes, the plugin's notes in one folder `Better Cooking/` (#438), a calmer design ([design guide](design-guide.md)). Price comparison and shopping plan are an experimental switch, off by default ([ADR 0020](adr/0020-price-comparison-is-experimental.md)). 1.2 was never released; its work went into 1.3 (betas only). |
| **1.4**            | Several AIs           | Several own AIs at once, chosen at each AI action ([ADR 0022](adr/0022-several-own-ais.md)), several receipts in one run read by your AI with one click, the price of one item over time, "What can I cook?" with one AI button and without chips; in the experimental shopping plan stops chosen together for one trip and a cost per km of 0.30 EUR.                                                                                                                                                                                                                                                                                                             |

## 1.0: Community Directory (done, listed 29.11.2026)

Same functions as 0.9.3 plus the improvements work of #171, with documentation and the listing.

- Tested on desktop and phone, beta testers via BRAT (#4, done).
- README and listing screenshots (done), [user guide](user-guide.md) and [developer guide](developer-guide.md).
- Improvements after a first version: always asked from the processor, an "Improve with …" button, and a way out of a waiting proposal (#171, done, merged for 1.0).
- Release 1.0.0, preview scan and submission at community.obsidian.md, scan findings cleaned up in 1.0.1 to 1.0.3, public repository, private vulnerability reporting (#8, done). Before outside contributions are accepted: branch protection and contributor license agreement (#193).

## 1.0.4: Quality after the listing (done, 30.11.2026)

Fixes users of the listed version can see now.

- The "Fetch again" dialog no longer says that Claude and GitHub only create new notes (#186).
- On tablets (iPad), Obsidian's button padding no longer overrides the plugin's buttons (#185).
- A review whose note lost its job ID no longer stays hidden and blocks feedback (#146).
- List notes use the shared name helper, so a name that differs only in case or Unicode form no longer fails (#150).
- One helper for the message of an exception instead of several copies (#151).

## 1.1: Beta channel, first start, more AI providers (done, 30.11.2026)

Released as 1.1.0 after four betas.

- Beta releases through `manifest-beta.json`, so betas reach testers only and never the listed version (#175).
- A first-start guide for new users: recipe folder, language, how imports are read, and connecting an own AI in a few steps (#195).
- What is new: after a larger update the view shows the highlights once, shipped inside the plugin (#196).
- Presets and a connection test for other AI providers (Gemini, Mistral, OpenRouter, Groq, LM Studio and more), tested per provider (#197).
- A discarded improvement on another device is announced to the device that waits for it (#160); with Obsidian Git not yet, because the plugin settings of both devices conflict (#231).
- A proposal that waits for review is never applied without a click, also after a restart (#201).

## 1.3: Receipts and design (done, 10.12.2026)

Released as 1.3.0 after betas; there was no public 1.2.

- Receipts of any chain with a purchase history, reached from the shopping list ([ADR 0014](adr/0014-receipts-and-purchase-history.md), #450). Pictures, screenshots and PDFs without text are read by your own AI; Ctrl+V, a drop from the file explorer and a paste button on phones. In an existing vault receipts lie next to your notes (#494).
- "What can I cook?" with ideas from your AI and a picture for recipes saved from them, assumed steps marked, settings in the view, the shopping list by category.
- Loyalty cards with QR codes and their own row in the navigation; the plugin's notes of a new vault in one folder, `Better Cooking/` (#438, [ADR 0015](adr/0015-folders-for-the-plugins-notes.md)).
- A calmer design by the [design guide](design-guide.md).
- Price comparison and shopping plan behind an experimental switch, off by default (#485).

## 1.4: Several AIs (done, 16.12.2026)

Released as 1.4.0 after ten betas.

- Several own AIs at once, each with its own key, and **with: …** at every AI action ([ADR 0022](adr/0022-several-own-ais.md), #519).
- Several receipts in one run, read by your AI with one click, a run that goes on while you look at other pages, and the price of one item over time (#551, #594, #601, #460).
- "What can I cook?" with one AI button and without the "Understood" chips (#593, #624).
- Experimental shopping plan: stops chosen together for the shortest trip, a cost per km of 0.30 EUR by default, a reason for every store not on the route (#611, #626, #633).

## Next

- **1.4.1** (milestone 1.4.1, in beta): the design pass of the shopping plan (#516): the shopping list by store with the plan's prices (#646), the plan page as a short recommendation (#647), REWE and EDEKA found by the store search (#645); the versioning scheme (#576).
- **1.4.2** (milestone 1.4.2): the rest of the receipts work (#450, #454, #517), stores the plugin does not support, with flyers the user imports (#414).
- **1.4.3** (milestone 1.4.3): one list for all AIs and processors (#579), smaller Claude models for the processor (#518), research on use on several devices (#546).
- **1.5** (milestone 1.5.0): real driving distance for the tour (#627), more from free AI tiers with a fallback on a used-up quota (#505).

## After 1.0

Ideas, one line each. The number is the place to discuss.

### Features for users

- Calendar integration for the meal plan, not only an exported file (#67).
- Shopping plan: experimental in 1.3, rebuilt in 1.4.1 (#516); then prices from flyer photos and a flyer catalog page for the app ([ADR 0012](adr/0012-shopping-stores-prices-offers-cards.md), #238, #12).
- Real phone timers that ring with a locked screen, through iOS Shortcuts or Android (#122).
- Step images from the video: a processor returns a still per step, shown under the steps (#172).
- PDF export on mobile without the print dialog (no issue yet).
- A model on the device as an optional companion plugin, desktop first, for imports without any vendor (#83).
- Processors hand their result to the plugin without Git, so vaults without Git work (#13).
- After sending a job, offer to push the changed note at once with Obsidian Git, so the note and the job travel together (#168).
- Web app and mobile app that reuse the pure modules (#16).

### Quality and technology

- Known technical debt: German section names and identifiers in places (see the end of [architecture.md](architecture.md)).
