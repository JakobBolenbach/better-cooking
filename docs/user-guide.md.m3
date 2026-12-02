# User guide

This guide is for people who use Better Cooking. You do not need to know anything about programming. Developers: see the [developer guide](developer-guide.md).

Better Cooking turns Markdown notes in your Obsidian vault into a recipe collection: overview, search, a recipe page with a servings calculator, a step-by-step cooking mode with timers, a shopping list and a meal plan. Your recipes stay plain notes in your vault. Without the plugin they are still readable.

Where this guide says "Settings", it means the page **Settings** in the Better Cooking view (below the lists in the navigation; on a phone in the menu). The same options are also in Obsidian's Settings → Better Cooking.

## Contents

1. [Install](#install)
2. [First start](#first-start)
3. [Your recipe notes](#your-recipe-notes)
4. [Overview and search](#overview-and-search)
5. [The recipe page](#the-recipe-page)
6. [Cooking mode and timers](#cooking-mode-and-timers)
7. [Adding recipes (import)](#adding-recipes-import)
8. [Improvements, review and feedback](#improvements-review-and-feedback)
9. [Ingredients per step](#ingredients-per-step)
10. [Shopping list](#shopping-list)
11. [Meal plan](#meal-plan)
12. [What can I cook?](#what-can-i-cook)
13. [Share and print](#share-and-print)
14. [Translate](#translate)
15. [What is new after an update](#what-is-new-after-an-update)
16. [Settings](#settings)
17. [Privacy, network and costs](#privacy-network-and-costs)
18. [Troubleshooting and FAQ](#troubleshooting-and-faq)

## Install

You need Obsidian 1.11.4 or later. Better Cooking works on desktop and on phones and tablets.

**Community Directory (recommended).** In Obsidian open Settings → Community plugins → Browse, search for **Better Cooking**, then Install and Enable. Updates come through Obsidian. For beta versions or a manual install, use one of the two ways below.

**BRAT (beta versions, automatic updates).** BRAT is a community plugin that installs plugins from GitHub.

1. Install and enable **BRAT** from Community plugins → Browse.
2. Command palette: **BRAT: Add a beta plugin for testing**, enter `JakobBolenbach/better-cooking`, confirm.
3. Enable **Better Cooking** under Settings → Community plugins.

BRAT installs the newest published release or pre-release. A release that is still a draft on GitHub is not visible to it. Details and the steps for a private repository: [beta-testing.md](beta-testing.md).

**Manual.**

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/JakobBolenbach/better-cooking/releases/latest).
2. Copy them into `<your vault>/.obsidian/plugins/better-cooking/`.
3. Restart Obsidian and enable **Better Cooking** under Settings → Community plugins.

Repeat on every device. Your recipe notes sync with whatever syncs your vault (Obsidian Sync, Git, iCloud and so on). Tokens and keys are stored per device, see [Privacy, network and costs](#privacy-network-and-costs).

## First start

The first time you open the recipe view, a guide opens instead of the empty overview (existing users see it once after the update that brought it). It takes a minute and every step can be skipped:

1. **Welcome:** a sentence on what Better Cooking does and the **Language** of the interface.
2. **Your recipes:** the **Recipe folder**. The folders of your vault are listed with the number of recipe notes in them, the one with the most first; the folder that is set now says how many recipes it holds ("Your recipe folder: Recipes, 34 recipes"). The folder you pick is applied with **Next**. If the folder does not exist yet, **Create and use the folder** creates it. Here you also choose the **Language of new notes**.
3. **How should recipes be added?** Three cards, in plain words; tap anywhere on a card's title or text to choose it. **Without AI:** recipe websites with recipe data are read by the plugin, captions and pasted text by simple rules; free, nothing leaves your device except loading the page. **Your own AI:** any provider with your own key; you pay the provider or use its free tier, and the recipe text goes there. **Claude or GitHub:** a processor, a Claude routine or a GitHub Action you already use; it needs tokens, so the card links to [Processors](#processors) and opens **Settings → AI and import** in the view. The card that matches your current settings says **Current**. Choosing **Without AI** yourself while another way is set up writes the processor "None": your tokens and key stay saved, but imports no longer use them.
4. **Your own AI** (only if you chose it): pick the provider (it fills in a suggested **Model**, which you can change), paste the key (it is stored on this device only and never shown again), and press **Test**. Test sends one tiny request to the provider you chose and saves nothing; nothing is sent or saved before you click. **Use this AI** saves provider, model and key and makes it the way of importing, only if a key (unless none is needed) and a model are there; **Later** and **Back** save nothing. If the way you use already means your own AI (for example Automatic with an AI set up), it stays as it is. An existing setup is shown ("Set up now: OpenAI, key saved.").
5. **Your first recipe:** try it right here. **Paste a link** opens the normal import over the guide; once you sent it, you come back to the guide (closing the import without sending keeps you on this step). **Add an example recipe** creates a small tomato soup with a drawn picture in your recipe folder in the language of new notes (it never overwrites a note, and you can delete it any time). **Go to my recipes** (or **Start with an empty folder**) moves on without either.
6. **All set:** the guide says it is done and what happens next: the example recipe it added, or what happens with the link you sent (a recipe read on your device is there at once; Claude or GitHub need a few minutes, you do not have to wait). It lists where to find the shopping list, the meal plan, timers and settings. **Open the example recipe** opens the soup, **Go to my recipes** or **Done** closes the guide.

**Skip** moves on to the next step, **Back** returns, **Skip setup** or **Done** (or leaving the page in any other way) closes the guide; it does not open by itself again. It stays per vault, so your other devices do not show it again. To see it again, run the command **Run the setup again** or press **Run the setup again** under **Settings → Advanced**. The guide writes only the settings you see in it, the example recipe and, when you press the button, the recipe folder.

**Change something later:** open **Settings** below the lists in the navigation of the view (gear icon; on a phone: the menu button, then **Settings**), then **AI and import** or **Recipe folder and notes**. **Change AI**, **Change how recipes come in** and **Change recipe folder** each show what is set now and open just that step of the guide, with the same **Test** for your AI. **Back** leaves it without saving anything; the step's own button (**Use this AI**, **Save**) saves it, and the page says **Saved.** **Change AI** changes only provider, model and key, not how recipes come in; choose **Your own AI** under **Change how recipes come in** to use it for imports. **Claude or GitHub** is set up in the settings, the step links there. Pressing **Confirm** on a key warning saves at once. **Run the setup again** starts the whole guide, like the command.

Without the guide, the same steps by hand:

1. Open the chef's hat icon in the left sidebar, or run the command **Open recipes**.
2. Settings → **Recipe folder**: choose the folder with your recipe notes. The default is `Recipes`. An empty or missing folder is fine; the first import creates it.
3. Optional: set **Language** (the interface) and **Language of new notes** (what the plugin writes into notes). Both default to Obsidian's language.

Better Cooking only reads notes directly in the recipe folder. Notes in other subfolders of it (for example `Recipes/Bread/`) are not read, and neither are `Bilder`, `Vorversionen` and `Verbesserungen`, which the plugin uses itself. If the overview is empty although you have recipes, check the folder in the settings.

## Your recipe notes

A recipe is a Markdown note with a few fields at the top (frontmatter) and sections for ingredients, steps and tips:

```markdown
---
type: recipe
status: to-try
yield: 4 servings
---

# Tomato Soup

## Ingredients

- 800 g tomatoes
- 1 onion

## Steps

1. **Simmer (20 min):** Cook everything until soft.
```

English and German names are both understood, also mixed. You do not have to write notes by hand: the import and the recipe editor do that for you. The full list of fields, sections and the exact line formats is in [recipe-format.md](recipe-format.md).

The main fields (English names; the German ones are in the format document): `type`, `status`, `category`, `source`, `author`, `image`, `yield`, `servings`, `time_active`, `time_total`, `rating`, `last_made`, `created`, `updated`. Imports add `import`, `import_via`, `import_hash` and a job `job`; translations add `translation_of` and `language`.

What the plugin writes into your notes is limited on purpose: status, rating, last made, attempts, and the parts you change in the editor or accept from an import (the plugin lists what it writes in [architecture.md](architecture.md)). Parts that you do not touch keep their exact text, including your formatting and line endings; sections and fields of your own stay as they are. What an import, **Fetch again** or an applied improvement replaces is only the imported parts (title, description, yield, times, ingredients, steps, tips and the cover image), and only after you confirmed or when none of them was edited by you.

## Overview and search

The overview shows recipe cards with photo, time, category, status and rating. On a wide window the sidebar holds the lists and the search; on a narrow one open **Lists and view**.

- **Lists:** All recipes, Tried and tested, To try, Recently cooked, Discarded, and one list per category.
- **Search:** type in the search field, or press `/` anywhere in the view. It searches title, ingredients, category, author, description, steps, tips and notes, instantly and offline. It forgives typos, treats "ä" like "ae" and finds parts of compound words (`mehl` finds `Dinkelmehl`).
- **Imports:** recipes that are still being fetched show as cards at the top, with their state. Failed imports are listed under **Failed imports** with **Open** and **Remove**.
- **Appearance:** Light, Dark or Automatic, in the sidebar and in Settings. Colors (Settings → Colors): Better Cooking (default), Calm, or the colors and fonts of your Obsidian theme.

Press `Esc` to close the topmost layer: a dialog, then cooking mode, then the recipe page (cooking mode lies on top of it).

## The recipe page

Tap a card to open the recipe.

- **Status and rating:** To try, Tried and tested or Discarded, and 1 to 5 stars. Discarded recipes leave the normal lists but stay in your vault.
- **Servings:** the minus and plus buttons next to the servings change the number; the back button returns to the original. A recipe without a servings number has the buttons ½×, 1×, 2× and 3× instead. The **ingredient list** is converted and rounded sensibly (grams, millilitres, fractions for spoons). The text of the **steps** keeps the original amounts: when you changed the servings, a note under the ingredients says so. The ingredients shown in cooking mode and in a written `Ingredients:` line of a step (including an own amount for a part) are converted too.
- **Ingredients:** tap an ingredient to tick it off, for example when you already have it. Ticked ingredients stay off the shopping list when you tap **Add to shopping list** (the button then says **Add unchecked to shopping list**).
- **Steps:** every duration in a step is a timer button. A small line **Ingredients:** under a step shows what that step uses (see [Ingredients per step](#ingredients-per-step)).
- **Source line:** shows author and source, and below it how the recipe was read: "Read without AI (recipe data of the page)", "Read without AI (recognised from the text)", "Read with your AI", "Translated with your AI" or "Read by Claude or GitHub". Use it to judge how far to trust a recipe: a recipe read by rules from a caption deserves a second look.
- **Made today / Note an attempt:** records that you cooked it (sets "last made") and lets you write down what you changed and how it turned out. Attempts are listed in the note, newest first. **Undo** is offered for a short time.
- **Assumed steps:** if some steps are only guessed (see [Recipes from videos](#recipes-from-videos)), the yellow box under the header (the import state) says "1 of 3 steps are assumptions" and has the button **Assumptions are right**. It waits, and says so, while an improvement is running or a proposal waits for a look. After you tap it, a quiet line says "Assumptions confirmed."; **Undo** is offered like for other changes. Only imported notes (with an import state) show this.
- **Plan** adds the recipe to the [meal plan](#meal-plan).
- **Share** in the top bar: see [Share and print](#share-and-print).
- **Cook** in the top bar starts [cooking mode](#cooking-mode-and-timers).

### The ⋯ menu

The **⋯** button in the top bar holds the less frequent actions:

| Item                                                     | What it does                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Edit**                                                 | Opens the recipe editor: title, yield, times, category, ingredients per group, steps (with title, text and ingredients) and tips. Only what you change is written. A notice with **Undo** follows for 10 seconds. If the note changed meanwhile (sync), you choose per part which version counts. |
| **Fetch again**                                          | Reads the source of a recipe imported from a recipe website once more (not for social media posts, pasted text or translations) and lists what would change. Nothing is written until you tap **Update**. The old version is saved in `Vorversionen`.                                             |
| **Something wrong? Fetch again with feedback**           | Say what is wrong (for example "the oven must be at 200 °C") and the recipe is read again with that hint. See [Feedback](#feedback).                                                                                                                                                              |
| **Improve with Claude** / **Improve with GitHub Action** | Sends one improvement run to your processor, see [Improvements](#improvements-review-and-feedback). Only for a recipe the processor did not read.                                                                                                                                                 |
| **Translate**                                            | Writes a translated copy with your own AI, see [Translate](#translate).                                                                                                                                                                                                                           |
| **Open in Obsidian**                                     | Opens the plain note.                                                                                                                                                                                                                                                                             |
| **Delete recipe**                                        | A dialog first lists everything that goes: the note, images no other note uses, older versions, translations and meal plan entries from today on. Nothing happens before you confirm. It also offers to set the recipe to **Discarded** instead.                                                  |

Which items you see depends on the recipe.

**Your edits are protected.** When you edit a part of an imported recipe by hand, **Fetch again** and improvements know it (as long as the recipe has a fingerprint, see Troubleshooting) and do not choose that part by default: it says "edited by you, stays". Under **Choose parts** you can take it anyway. Every write saves the old version first and offers **Undo**, directly afterwards; later the copy in `Vorversionen` is the way back.

## Cooking mode and timers

Tap **Cook** on a recipe page. Cooking mode shows one step per screen in large type, with the ingredients of that step ("In this step"), scaled to your servings. The screen stays on.

- **Change step:** on a touch screen tap the left side (back) or the right side (forward) of the step area. On the desktop use the **Back** and **Next** buttons or the arrow keys. Buttons, links and timer buttons keep their own tap.
- **Continue later:** if you leave cooking mode and start it again for the same recipe within 12 hours, it continues at that step ("Continuing at step N", with **Start over**).
- **Leave:** **Exit cooking mode**, `Esc`, or open another page.

### Timers

Tap a duration in a step to start a timer. Several timers can run at once.

- **The timer bubble** is a small round button with the time left of the next timer, a ring for progress and a badge for further timers. **Drag** it anywhere; it snaps to a side edge and remembers its place on this device.
- **Tap the bubble** to open the list: pause, resume, **+1 min**, remove, **Stop**. Close it with the bubble, the close button, `Esc` or a tap outside.
- **When a timer ends**, the bubble pulses and a gong repeats until you tap **Stop** (for at most two minutes). A tap on the pulsing bubble stops the alarm and opens the list. On the desktop you can also allow a system notification; a click on it opens the recipe.
- Timers keep running when you close the view and after a restart. They are stored on the device and write nothing into your vault. Volume: Settings → Timer volume.

**On a phone the timer rings only while Obsidian is open.** Plugins cannot send notifications on a phone, and the phone stops the app when the screen is locked. Better Cooking keeps the screen on while a timer runs. For anything that must ring with a locked screen, use the clock app of your phone as well.

## Adding recipes (import)

Press **Fetch recipe** in the sidebar (or run the command **Fetch recipe from link or text**) and paste a link or the recipe text. The dialog tells you what it detected and how the recipe will be read, before you start. If the same source is already in your collection, it says so and offers **Open** or **Fetch again anyway**.

### Which way is used

What happens depends on what you paste and on the setting Settings → **Processor** (see [Processors](#processors) below). Without any account, the left column of the table is what you get.

| You paste                                             | **None** (or nothing set up)                                                               | **Own AI**                                                          | **Claude** or **GitHub Action** (chosen)                                                                                                                 |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Recipe website with recipe data**                   | Read by the plugin in seconds, no AI.                                                      | Same.                                                               | Same, unless you turned off **Read recipe websites in the plugin**: then the processor reads it.                                                         |
| **Website without recipe data**                       | Message: paste the recipe text instead.                                                    | The page text goes to your AI provider; the plugin writes the note. | Sent to the processor as a job: minutes, arrives through Git.                                                                                            |
| **Recipe text**                                       | Split by simple rules. Headings like "Ingredients" help.                                   | Your AI extracts the recipe; the plugin checks the answer.          | Sent to the processor as a job: minutes, arrives through Git.                                                                                            |
| **Instagram, TikTok, YouTube, Pinterest** (see below) | The plugin reads the public page, then rules on the caption, or the linked recipe website. | Same, but your AI reads the caption.                                | The plugin reads the page and saves a first version at once; the processor then improves it. If the post cannot be read, the processor gets it as a job. |
| **Recipe that exists only in the video**              | Paste the text.                                                                            | Paste the text.                                                     | The post goes to the processor as a job, which may watch the video.                                                                                      |
| **Facebook**                                          | Not read (login needed): paste the text.                                                   | Not read: paste the text.                                           | Sent to the processor as a job.                                                                                                                          |

**Automatic** behaves like the first of Claude, GitHub Action or Own AI that is set up, and like None if nothing is. A small difference: with Automatic a processor takes over a social media post only when the plugin found no recipe in it.

**When text leaves your device, and what it costs.** The left column never sends your text anywhere (a website you paste is loaded, as in a browser). With **Own AI**, the text (or the page text) goes to the AI provider you configured, after your click. With **Claude** or **GitHub Action**, the link or text goes to your own routine or workflow, the result takes 2 to 5 minutes and comes back through Git, and every run uses quota or can cost money at that service. For GitHub the text is visible in the Actions run of your repository. The import dialog tells you the way before you start.

After a plain text import the notice says "Split up without AI, please check ingredients and steps". Do check: rules are good, not perfect.

### Processors

Settings → **Processor** chooses who reads imports:

- **Automatic:** Claude if it is set up, otherwise GitHub Action, otherwise your own AI, otherwise none.
- **None (import without AI):** websites are read directly, pasted text by rules. Translating still needs your own AI.
- **Claude:** sends the link or text to your own scheduled task at Anthropic. Needs your Anthropic account, a **Claude token** and the **Routine ID**.
- **GitHub Action:** starts a workflow in your own vault repository. Needs a **GitHub token** and the **Repository**.
- **Own AI:** your own key at an AI provider or any OpenAI-compatible server (also a local model such as Ollama), set up under **Own AI** in the settings, see [Setting up your own AI](#setting-up-your-own-ai). It is an option of this setting but not a processor in the sense of the [import contract](import-contract.md): the plugin itself sends the text to the AI, checks the answer and writes the note, so no Git is needed.

In this guide **processor** means Claude or the GitHub Action: a service outside the plugin that writes a note into your Git repository. Setting up the routine or the workflow is described in [import-contract.md](import-contract.md); it is a task for people who are comfortable with Git.

A processor is only needed for pages without recipe data, for better results from text, and for recipes that exist only in a video.

### Social media

Better Cooking reads the public page of the one post you pasted, like a browser without login: caption or description, cover image and author. If the caption holds a recipe, it is handled like pasted text. If the post links to a recipe website, that page is read (up to three links are tried; short links and bio pages are never followed). A recipe that sits only in the video, or behind the profile link, needs you to paste the text or a processor.

Things to know:

- Instagram only answers a request that looks like a mobile browser. Sometimes it still gives nothing; then paste the caption.
- Platforms can change their pages without notice. When reading stops working, pasting the text always does.
- The platforms' terms forbid automated collection. Better Cooking makes a single request that you start, never a crawl.
- With **Claude** or **GitHub**, the plugin first writes a **first version** from the post at once, then asks the processor for a better one, see [Improvements](#improvements-review-and-feedback).

### Recipes from videos

Many reels show the preparation only in the video. With **Claude** or **GitHub** as processor, an AI can watch the video for you. The page **Settings**, category **AI and import**, has the entry **How video reading works**, and the import dialog links to it for a video post when a processor is set up. This section holds the same in more detail.

**What happens.** The routine of your processor gets the post's video from Apify and downloads it. An AI watches it and writes the recipe. The result is a proposal for the recipe the plugin wrote first, like every [improvement](#improvements-review-and-feedback): on the device that started the import it is applied at once if you changed nothing by hand (with **Undo**), otherwise it waits on the recipe page until you have looked at it and applied it. If the plugin could not read the post at all, the result arrives as a new recipe.

**What you need.**

- Your processor routine (see [Processors](#processors)).
- An Apify account. Apify hands over the video.
- The video addresses of Instagram and TikTok on the list of allowed domains of the routine's cloud environment.
- Optional: a Google Gemini key, stored in that environment as a network secret. With it the whole video goes to Gemini (YouTube as a link). Without it Claude looks at about one frame per second (at most 30) and uses the platform's subtitles. Speech is not recognised, so a reel with only music stays mostly assumed.

**What it costs.** Per reel, Apify charges a small fee for the post (see your Apify plan). Gemini is free within Google's free tier, otherwise about half a cent for a minute of video. Without Gemini the frames count against your Claude quota.

**Where your data goes.** The video goes to Apify and to Google (Gemini) or Anthropic (Claude). Faces and voices in it go too. On the free tier, Google may use the data to improve its products. The video is never stored in your vault.

**If a part is missing.** Without the routine, only the text of the post is read. Without Apify there is no video, only the text. If the domains are not allowed, the download fails and only the text is read. Without a Gemini key, Claude sees frames, as above. YouTube without a key: only the description is read.

**Seen or assumed.** Each step ends with a marker. `(Video 0:12)` means the step was seen or heard at that time. `(Assumption: why)` (German notes: `(Annahme: Grund)`) means it was guessed. A recipe with at least one guessed step is marked **partial**, and the page says "1 of 3 steps are assumptions."

**Older notes.** A note that Claude improved before this version may already have the older marker `(Annahme)` or `(Assumption)` in a step. It counts as an assumption: after the next change of the note (an improvement, **Fetch again**, saving the editor) the note may show as **partial** with the line about assumptions; tap **Assumptions are right** if they are fine.

**Confirming.** If you check the guessed steps and they are right, tap **Assumptions are right** on the recipe page. The recipe becomes **done** unless another reason for **partial** remains (then the page says so and the state stays **partial** for that reason). The markers stay in the text, because confirmed does not mean seen. If you edit the steps afterwards, the confirmation stays valid for notes written by a processor and edited in Better Cooking; if you change the steps in another editor or the steps are replaced by a later improvement or **Fetch again**, tap the button again. A confirmation that a processor writes into a note is ignored and removed when the note arrives.

### What you see while it runs

A recipe fetched by Claude or GitHub shows as an import card with **Fetching …** and the start time. A run takes 2 to 5 minutes. After 8 minutes the card says **Taking longer**; **View run** shows why. After 20 minutes without a result it is marked failed.

- **Pull now:** if the community plugin **Obsidian Git** is installed, this button fetches new files from your Git repository right away. Otherwise the card says the recipe arrives with your own sync. After the button you wait up to a minute; the card says honestly when nothing has arrived yet.
- **Sync during an import** (Settings, on by default): while an import that this device started waits, Better Cooking asks Obsidian Git to pull on a regular schedule, so you do not have to press anything. It applies to all your devices.
- **Retry** starts the same import again. A failed import can be retried at once. A running one can be retried after two minutes and after a question, because the first run cannot be stopped and a second one can mean double cost and duplicate notes.
- **Remove import** drops the card. A failed import also leaves a small note about the failure; **Remove** deletes it after a question.

## Improvements, review and feedback

### First version and improvement

When you import a social media post and Claude or GitHub is set up, the plugin does not make you wait:

1. It reads the post itself and saves a **first version** at once. The recipe appears in the overview with the badge **Being improved** and, below the source line on the recipe page, a line "Claude is improving this recipe right now. You can already use and edit it." (with **Pull now** and **View run**) Cook from it, edit it, plan it.
2. A first version is only a preview. The processor is always asked for a better one in the background, for example because it can watch a video or read the comments, also with the processor set to Automatic and also when the first version looks complete. The import dialog says so before it sends. Each improvement is a run that can use up quota or cost money at the processor. The setting **Instant first version from the post** (on by default) controls this; with it off, a processor you chose on purpose gets the link without any reading by the plugin, while with Automatic the plugin still reads the post, saves the result and sends only an incomplete one to the processor (without a first version). The setting appears when the processor is Automatic, Claude or GitHub Action and one of them is set up; with None or Own AI a social post is read and saved without a first version.
3. When the improved version arrives, it is applied to the note.

An improvement is never a rewrite behind your back:

- **Your hand edits stay.** The same rules as **Fetch again** apply: parts you edited are kept.
- **Applied at once** on the device that started the import, if none of the parts you edited by hand would change and the improvement contains nothing suspicious (for example commands for other plugins). Other devices show it for review after a short wait. A notice "Improved: …" offers **Undo** (only while the note is exactly as the improvement left it).
- **Otherwise review:** the recipe page shows the banner **Improved version ready** with **Review**. The review says in one sentence what the improvement changes ("Claude improved: description, times, ingredients, steps 7 → 10"). **Apply** takes everything; the current version is backed up and you can undo. Parts you edited yourself are not chosen and stay. **Choose parts** opens the list of parts with a before and after of each; tick what to take. **Not now** keeps the improvement for later, **Discard improvement** deletes it. An **Undo** follows after applying.
- **No fingerprint, no way to tell your edits:** for such a recipe the review says that edits cannot be detected, selects every part, backs up the current version and offers **Undo**. **Fetch again** and feedback show the same list.
- The old version is always saved in `Vorversionen` first.

**Improve with Claude / Improve with GitHub Action.** A recipe that the processor did not read (read from the page data, by rules or by your own AI) offers **Improve with Claude** (or **Improve with GitHub Action**) in the **⋯** menu and as a button in the source line, next to "Read without AI …". One click sends one improvement run without a hint. For a note without a source link a short question comes first: the recipe text then goes to the processor (with GitHub it is visible in the Actions run of your repository), and you confirm with **Send to Claude** (**Send to GitHub Action**). The button is not offered for translations, for recipes that Claude or GitHub already read, or while an improvement is running or waits for your look.

**When an improvement does not come.** The recipe page keeps a line: "Improvement by Claude not started: reason" (the request could not be sent) or "No improvement arrived" (nothing came within 20 minutes). The first version stays and is fully usable. **Retry** starts a new run, **Close** hides the line. It also goes away when a new run starts, and after 7 days.

### Feedback

**⋯ → Something wrong? Fetch again with feedback** lets you write what is wrong, up to 1000 characters, for example "The oven must be at 200 °C, not 180 °C." What happens depends on your setup:

- **Your own AI is set up:** the AI reads the page (or the post's caption, or the note's own text) again together with your feedback. You see the usual change list and nothing is written until you tap **Update**.
- **Only Claude or GitHub:** the button **Send to Claude** (or **Send to GitHub Action**) starts an improvement with your feedback. The result arrives as an improvement as described above. Until then the recipe says "open".
- **Nothing set up:** the dialog offers **Edit by hand**.

Your feedback is information for the reader, not a command: it may correct facts, it cannot change the reader's task. Feedback is not available for translations and old versions, and not while an improvement of that recipe is running or waits for your review.

### Cards for an improvement without a recipe

Improvements arrive as a small file in the folder `Verbesserungen`. If you started the import on your phone and your computer pulls the file first, the computer may not yet know which recipe it belongs to. It then shows a card in the overview instead of creating a duplicate. Which card, and what to do:

- **Waiting for … , at most until …:** the note that expects the improvement has not arrived here yet, usually because the device that started the import has not synced. The card says since when it waits and until when at most (24 hours). What to do: open Obsidian on the other device and let it sync (Obsidian Git or your sync). **Open recipe** opens the recipe if it exists. **Discard** removes the improvement on all devices, including the one that expects it.
- **Improvement for "Recipe"** with **View and apply** and **Discard**: the recipe exists but carries another job ID (the number that ties a note to an import or improvement run), usually because a sync overwrote the change (for example two devices edited the same note at once). **View and apply** changes nothing until you press **Apply** in the review: then the improvement is merged in one step with a backup, hand edits protected and **Undo**. If the note changed meanwhile, nothing is applied and the card is checked again.
- **Failed improvement:** the processor reports that the improvement failed. It is not applied; you can discard it. The first version stays.
- **Recipe not found:** no recipe for this improvement exists any more. If the card offers **Save as a new recipe**, you can keep the improved version as a recipe of its own. If the hint says the recipe is gone, the improvement is not saved as a recipe and can only be discarded.

## Ingredients per step

Cooking mode shows the ingredients of the current step. There are two ways it knows them:

- **Explicit (best).** Write them in the note: an indented line right below the step.

  ```markdown
  1. **Beat the egg whites:** Beat egg whites with the salt until stiff.
     - Ingredients: Egg whites (Dough), Salt (Dough), Icing sugar (Dough)
  2. **Glaze:** Mix egg white and salt of the glaze.
     - Ingredients: Egg white (Glaze), Salt (Glaze), 285 g Water
  ```

  - Names as in the ingredient list, without amounts, separated by commas. A comma between two digits ("1,5 l") or inside brackets belongs to the item and does not separate.
  - Put an amount in front only for a part of an ingredient ("285 g Water").
  - Put the group in brackets when the same ingredient is in several groups ("Salt (Glaze)").
  - `Ingredients: none` says explicitly that the step uses nothing.
  - German notes use `Zutaten:`. Both words are read in every note.
  - Once one step of a recipe has such a line, steps without one show no ingredients. The recipe editor has a field for it per step, and the line is written by the own-AI import, feedback with your AI, translations, the editor and processors that follow the contract. Imports of websites and imports by rules do not write it; for those, cooking mode guesses.

- **Guessed.** For recipes without any such line, the plugin guesses from the words of each step. This works well for simple recipes and can be wrong for recipes where the same ingredient appears in several groups (a dough and a glaze). The editor tells you before you save which mode applies.

The recipe page shows the line in small type below the step. See [ADR 0009](adr/0009-ingredients-per-step.md) for the reasons.

## Shopping list

- **Add:** on a recipe page tap **Add to shopping list**. The ingredients go onto the list for the servings you see, without equipment and without the ingredients you ticked off.
- **Water is not added:** water in a recipe (also hot or cold water) is never put on the list. Salt, pepper and oil are, and so is mineral water. A line you write yourself, such as "6 Flaschen Wasser", stays.
- **Merged lines:** the same ingredient from several recipes becomes one line when the amounts can be added up: 500 g + 1 kg flour becomes 1.5 kg. Different products are never merged ("Dinkelmehl" is not "Weizenmehl"); when in doubt you get two lines. Details: [shopping-identity.md](shopping-identity.md).
- **Per recipe:** tap a line that several recipes share to see **Needed for** with the amount per recipe. Removing a recipe from the list takes exactly its amount off where its share is known; where it is not (for example an item you changed by hand), the item stays with its full amount.
- **Stores:** Settings → **Stores**, one line per store: `Market: flour, milk`. New items then go under a heading `## Market`. Words also match at the end of compounds ("Weizenmehl" goes where "Mehl" goes). Items you move under a store yourself go there next time.
- **On the page:** tick items, add your own with **Add** (for example "2 onions"), **Remove done items**, **Open note**. Items you write yourself and recipes added through the meal plan work the same way.
- **Only one recipe:** tap a recipe chip under **For:** (a long title ends in "…"; the full name shows as a tooltip on a desktop and in the **Showing only …** note after you tap the chip) to show only the lines of that recipe, in the open items and in **Done**. A line several recipes share is shown for each of them; items you added yourself are hidden meanwhile, and so is **Remove done items**, so nothing out of sight is removed. A note **Showing only: …** says so; tap the chip again or **Show all** to see everything (the focus returns to the chip). When you tick the recipe's last open item the view stays on it, with **All done**, until you choose **Show all**. Adding an item yourself also shows everything. Only one recipe at a time. It is only a view, not stored, and gone when you leave the page. The **×** next to a chip is a separate button: it asks whether to remove that recipe's ingredients from the list.
- **Sort:** above the list three buttons choose the order of the open items: **By category** (the default), **A–Z** and **Z–A**. Sorting by name ignores case and follows the alphabet of the interface language, numbers count by value. With stores set, each store section is sorted on its own. Ticked items stay in **Done**, in the order of the note. The choice is remembered per device and only changes how the list is shown: the note is not rewritten.
- **By category:** by default the open items are grouped under small headings in the order of a typical German supermarket: produce, bread and bakery, dairy and chilled, meat and fish, dry goods, cans and jars, spices, oil and vinegar, sweets and snacks, frozen, drinks, household, other. With stores set, each store section is grouped on its own. The plugin guesses the category from the name of the item (German and English words; for compounds the last part counts, "Tomatenmark" is a can, "Kirschtomaten" are produce); anything it does not know goes to **More**. Ticked items stay in **Done**.
- **A plain note:** the list is an ordinary Markdown checklist (`- [ ] 1.5 kg flour · Bread, Rolls`) at the top of your vault, by default `Einkaufsliste.md` or `Shopping list.md`. It works without the plugin, in any checklist app. Settings → **Shopping list** changes the file.

### Stores and prices

The page **Stores & prices** (a button at the top of the shopping list, and in Settings → **Shopping list and stores**) keeps the stores you shop at and what things cost there. It is the base of the shopping plan; everything stays in one note in your vault, `Stores.md` or `Läden.md` next to the shopping list (Settings → **Stores note** changes the file). On this page you can also fetch prices (see **Fetch prices** below); without that, nothing leaves your device.

- **Find stores:** the main button of the Stores section. Type a postcode or a town (Kaufland needs the town too: "50667 Köln"), tick the chains (all are ticked at first; **Fristo** is the drinks store chain) and tap **Search**. Only then is anything asked, and only of the ticked chains, one after the other, with **Cancel** (Kaufland takes up to 41 pages, about 41 seconds). Each chain lists at most ten markets; tap **Add** at one and it is written to your note as a row of the table **Branches** (**Filialen**) with its chain, name, address and market number (`Use` is `yes`), and the page offers to fetch the prices of its chain at once. A town that exists in several regions says "Please give a postcode"; a changed page says "Page changed, update needed". Aldi Nord and Aldi Süd need no market: each is one entry for all its stores ("No store needed"). Aldi Süd is always offered. Aldi Nord is not offered as a result only where it surely has no stores (by the first three digits of the postcode: the area and both neighbouring areas have no Aldi Nord store), and a line says why ("Aldi Nord probably has no stores here, Aldi Süd serves this area"); the chain stays in the result with its own **Add** button, so you can still add it. On a border, in a thin area, and with a town and no postcode, both are offered. A store you already have keeps working wherever it is. Your postcode or town is not sent: the chains' store lists are downloaded and searched on your device. A Penny region is taken only from Penny's store list: before the first fetch of Penny in a week, if the region of its market is not confirmed yet (by a fetch or a search this week), the market is looked up in the list (about 4 MB) and its region is kept in Penny's prices note; the list is read once per fetch and not again while the region is confirmed for the week. A market that is no longer in the list is noted in that prices note and the next store of the chain in your table is tried at once; only when none is left the bar says "the markets are not in the chain's list any more" and you add a store of the chain with **Find stores**. "Search" and "Fetch prices" never run together: while one is on, the other waits.
- **Other store:** **Other store (prices by hand)** (a secondary button) adds a store with a name and, if you like, a place (town, postcode; it is only a label). The form has no distance field any more; a `- Distance:` line you write in the note is still read and kept. Tap a store to change or remove it (if the note changed in the meantime, for example by sync, nothing is written and the page says so; the form then shows the note as it is now with what you typed, and if the store or price you were changing is gone, **Save as new store** / **Save as new row** adds it again while a changed row stays as it is); removing also removes its prices, and lines you wrote yourself in the store's section stay in the note.
- **Price book:** **Price by hand** (a secondary button) takes the store, the item (the general name, for example "Tomato sauce"), brand, price, amount, an offer's start and end, the day you saw it, the source and **App only**. The amount says what the price is for: a pack (`500 g`, `6`) or loose goods (`per kg`, `per l`; German `je kg`). Prices are listed by item, the ones valid today first and the cheapest per kg, l or piece first; an offer that ended or has not begun comes after them. Money and dates are shown as your interface language writes them. A price without an end date is a regular price and never expires; with a start or end date it is an offer and counts only in that period. Dates are written `2026-12-31` or `31.12.2026`.
- **The note:** each store is a `## Store` section with optional `- Place:` and `- Distance:` lines (German `Ort`, `Entfernung`) and `- Tip:` lines you write yourself; the prices are one table `| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |` (German headers `Laden | Artikel | Marke | Preis | Menge | Ab | Bis | Gesehen | Quelle` work too). You can edit the note by hand; the plugin changes only its own lines and rows and keeps the rest. A `##` section counts as a store only if it has a Place, Distance or Tip line, or its name is used in the price book, or it has no text yet; a section of plain notes such as `## General` is left alone. A store that has only its heading stops being a store once you write plain text under it (unless it has a Place, Distance or Tip line or a price); add a `- Tip:` line or a price to keep it. If your table lacks a column the form needs (for example From and Until), it is added when you save such a price; a first price added through the page usually adds the columns Seen and Source. Cells you wrote beyond the last header stay behind the new columns. The plugin writes in the language the note already uses (a new note: the interface language). If both `Stores.md` and `Läden.md` have content, the page shows the same notice as for two shopping lists and lets you choose. Put no secrets in it: it is synced like every note.

### Shopping plan

The button **Plan** on the shopping list opens the **Shopping plan**: a cheap plan for the open items of your list, from the prices in your Stores note (see **Stores and prices**). It only shows a plan; it changes no note. The better price counts, whether it is an offer or a regular price.

- **Best plan (at most 3 stores):** the plugin tries every set of up to that many stores and takes the cheapest. Every store after the first costs a fixed amount (time, till, fuel), and when every store has a hand-written `- Distance:` line, the trip counts too (the one-way distance twice, times 0.30 EUR per km). The cost per km (default 0.30) is under **More settings**; it counts only if every store in the plan has a `- Distance:` line. Without a distance for every store, travel is ignored; when some stores have a distance and others not, the page says "Trip not counted: no distance is noted for ..." and names the stores without one and the line to write (`- Distance:` in the store's section). A plan that leaves fewer items without a price always wins; then the lower total.
- **Only these stores:** tick the stores you will go to. Each item is bought at the cheapest of them; a store with nothing to buy says so and costs nothing. With no store ticked there is no plan.
- **What you see:** a section **Buy at <store>** with the items (the amount from your list and, for a priced pack, the pack count: "2 × 1 l Milch") and their prices, the subtotal per store, and the total with its parts; the total also says how many items it leaves out. An offer shows its dates, an app-only price says so, a regular price shows when you saw it, and one seen longer ago than the set age is flagged "old price". A price for a more general item is marked ("price for Mehl").
- **Not in this plan:** items no store of the plan sells, with the cheapest store and price elsewhere when you have one, otherwise the reason: "no price yet", only offers that are not valid today, or prices that do not fit the amount ("the prices are by weight, the list has 6: add a price per piece"). A need in pieces (2 onions) against a price by weight (per kg, a 2 kg net) is estimated with a typical piece weight for about 30 fruits and vegetables and the line says so ("≈ 200 g (estimated)"); per store an exact price (per piece, a pack of pieces) wins over an estimate; pieces and grams of one ingredient are one need, shown as "≈ 500 g" with "incl. 2 pcs estimated", and a store with only a price per piece gets that need back in pieces; dried or pickled goods and eggs or anything without a piece weight stay unpriced.
- **Amounts:** rows of one ingredient on the list add up (500 g and 1 kg flour are 1.5 kg), and no row with an amount is left out (a need that no price row fits is shown as missing). Spoons, cups, pinches, ounces, pounds and fluid ounces are converted into grams or millilitres as an estimate: 1 EL is 15 ml, 1 TL 5 ml, 1 Tasse 200 ml, 1 cup 240 ml, a Prise or Messerspitze 0.5 g, 1 oz 28.35 g, 1 lb 453.6 g, 1 fl oz 29.57 ml; between g and ml the plan uses a rough density of the ingredient (water, milk, stock and cream 1.0, oil 0.92, flour 0.55, sugar 0.85, powdered sugar 0.56, butter 0.95, honey 1.4, rice 0.85, the fresh leaves of the herbs below 0.1, everything else 1.0). "2 EL butter", "50 g butter" and "1 TL butter" are about 83 g, which the line shows as "you need ≈ 83 g (estimated)". A sprig, stem or handful (Zweig, Stiel, Handvoll) and the sheet of a herb (Blatt) means "at least one pack" and is covered by any pack of that herb, so "2 Zweige Thymian" with "1 TL Thymian" is one pack and never a missing row; a bunch or pot ("3 Bund Petersilie") is that many packs, is added up and never displaced, and is checked only against a row in bunches or pots (a pack with a size, "10 g", serves it only where the chain has no such row, one pack per bunch, marked as not checked; a bunch row of the same chain always wins): "3 Bund Petersilie" with "20 g Petersilie" stay two needs (a store that sells only bunches takes four packs, the last one marked as not checked), and "1 Bund Frühlingszwiebeln" with "2 Frühlingszwiebeln" stay two needs (a bunch and 2 pieces). Only the spoons and pinches (EL, TL, Prise) of a herb are covered by a bunch, pot, sheet or sprig you buy anyway; a firm amount ("20 g Thymian", but also "4 oz", a cup or a pound, which stay in the need) covers a sprig. The leaves of a herb ("10 Blätter Basilikum") against a pot sold "je Stück" are one pack, marked as not checked, never one pack per leaf; the leaves of bay (Lorbeer) and the sheets of gelatine are countable and count against a pack in pieces. A cup of herb leaves is light (about 25 g), not 240 g. For an ingredient that is no herb a sprig or handful gives way to any amount, but sheets do not: "6 Blatt Gelatine" with "10 g Gelatine" are two needs. Only for these herbs (Petersilie, Schnittlauch, Basilikum, Dill, Koriander, Minze, Thymian, Rosmarin, Salbei, Oregano, Majoran, Estragon, Kerbel, Liebstöckel, Zitronenmelisse and their English names) a price row in bunches or pots ("1 Topf") or per piece ("je Stück", the usual form of a pot in the shop data) may stand for an amount in grams, millilitres, ounces or cups, and only in a store that has no checked price for that herb (a pack with a size, "25 g", of the same chain wins): it is one pack, and the line says "at least 1 pack, the amount is not checked". For any other ingredient a bunch never stands for a weight. "12 Blatt Gelatine" (an ingredient that is no herb) are priced exactly against a pack in sheets or in pieces; against any other pack the line says the same, and only when the store has no exact price: a pack in pieces always wins over a cheaper pack of unknown size. An empty Amount in your own price row means the price is for what the list needs, also for bunches. Pieces and packs with a typical size are converted too, for the ingredients where the size is known: 1 Würfel yeast is 42 g, 1 Päckchen dry yeast 7 g, baking powder 15 g, vanilla sugar 8 g, 1 stick butter 113 g, 1 Becher cream 200 ml, 1 Becher yoghurt 150 g, 1 Zehe garlic 5 g, 1 Scheibe bacon 20 g, cheese or ham 25 g, bread 40 g. They are added to the other rows of the ingredient, so the need is really reached: "1 Würfel Hefe" and "10 g Hefe" are about 52 g, which takes two packs of 42 g; "2 sticks butter" and "100 g butter" are about 326 g, two packs of 250 g. A size written on the list line wins over these figures: "1 Becher Joghurt (500 g)" is 500 g, "2 Becher Sahne (à 250 g)" are 500 g. A pack in your price book written in such a unit ("3 Würfel", "4 Päckchen" of baking powder, "1 Becher") is read the same way, with the figure of the table (a 500 g Becher in your price book should say "500 g"); a price made from such a pack is marked as estimated. A unit with no known size for the ingredient (Päckchen pudding powder, Scheibe lemon, pint, quart) stays a need of its own and is never left out: the plan prices it as its own line, or lists it as an item without price. Only a row without amount, and the sprig and sheet units above, give way to a row with an amount of the same kind (loose or from a can). A can with a size ("2 Dosen Tomaten (400 g)") is its content (800 g) and takes pack prices only, not "per kg"; without a size it counts as pieces. The amount is priced from the price book: a pack price for the packs you need (a 400 g pack for 800 g is 2 packs), loose goods ("per kg") by weight, and "per piece", "je Stück" or "1 Stück" by the piece. Where a store has several pack sizes or products of an ingredient, the plan takes the cheapest combination that covers the need, also a mix such as "1 × 500 g + 1 × 250 g" (each part with its product and price, and its own "Not this product" and "Always this one"; "Always this one" on one part makes that product the only one, so the plan buys more packs of it and the other part is gone; a mix with a price that is only valid with the app says so); with the same total the plan takes the combination with fewer packs.
- **General prices:** a price for "Mehl" is a fallback for "Weizenmehl", by the same rule as in **What can I cook?** (when in doubt, different: "Dinkelmehl" is not "Mehl"). It is used only for a store that has no price of its own for "Weizenmehl", only if it is a pack price (not "per kg"), and the line says "price for Mehl".
- **Notes:** a store visited for one or two items only is shown with what the store and the way cost; when the items would be cheaper in another visited store, the note says what they save and how to leave it out (untick it, or use **Only these stores**). Also: what one more store would save or cover, stores that were not tried (only eight stores are compared) and stores without a price for your items.
- **Fetched prices (a note per chain).** Prices come per chain, not per store: chains have almost the same offers everywhere, and your stores serve the route. For every chain you use the plugin keeps one note in the folder `Preise/` (`Prices/`) next to the Stores note, named like the chain (`Preise/Penny.md`), with that chain's offers and regular prices. The plugin owns these notes and writes them when you fetch prices (below); a note you wrote yourself in the same form is read as well, but a note without the plugin's marker is never changed (the chain is skipped and says "Preise/Kaufland.md is not a Better Cooking note ... please rename or move it"). With such a note the plan takes its prices in the same pool as your own: the line names the product it priced ("Gemüsezwiebeln") and has two buttons. **Not this product** never takes that product for this item at this chain again; **Always this one** takes only that product while the chain has a price for it (tap it again to take it back). Both are written to the table **Product choices** in the Stores note, with the chain's name, so they hold from week to week. After **Not this product** a bar names the product and offers **Undo**. Where the product you chose costs more than the cheapest the chain has, the line says how much more. Each chain shows "Prices known for 12 of 30 items", because a chain that is known only by its offers is not one that does not sell the rest. A store name in the Stores note (a row of the table **Branches**, or a section of the beta with a chain) or in the price book or a product choice counts as its chain: a hand price for "Penny Köln" is a Penny price, and a fetched regular price that is newer than yours for the same item and chain replaces yours (on the same day yours wins, and a price without a date always stays). A store that is not a stop of a chain (a local shop) stays a store of its own. A struck-through "statt" price counts as an "earlier price" only where nothing better is known; an app-only price follows the setting. A note that is damaged (for example after two devices synced it together) is ignored, the plan says so, and the next fetch writes it again. Changes in these notes are overwritten: correct a price in the Stores note. Renaming or removing a store on the page does not touch a prices note any more. The plugin no longer writes the lines `Chain`, `Market`, `Region` and `Prices` in a store's section; **Find stores** adds a row of the table **Branches** instead.
- **Fetch prices.** A chain you use (a row of the table **Branches** of the Stores note with that chain and `Use` `yes`, or `auto` with coordinates inside your radius, which a radius search writes; a row `auto` without coordinates, such as the "Aldi Nord" entry that the switch makes from an old store, is only a guess and does not count: enter your place (the bar says so), or add the store again with **Find stores** so it has coordinates; a row with coordinates outside your radius is simply not used; Aldi Nord and Aldi Süd need no market number; Penny, Kaufland, Globus, Fristo and Lidl need a store with the chain's own market number, not a hand-made one or one from a map; Lidl is read only by its own button, see **Lidl flyer** below; the chain is written as "Aldi Nord" or "PENNY", "Aldi Süd", but not just "Aldi", which could be either) gets its prices from the chain's own website, **one market per chain**: the store nearest to your place that has the chain's own number, or the first one in the table when no place is set. Two stores of one chain are one chain: one fetch, one note. The button **Fetch prices** at the top of the shopping plan and of Stores & prices fetches, for every such chain, this week's offers (when the offer week has changed since the last fetch) and regular prices for the items on your shopping list that have none younger than 30 days, writes the chain's note in `Preise/` and the plan uses it at once. A fetched offer in the plan shows the day it was fetched next to its end day ("offer until 5 Dec · as of 2 Dec"). It shows progress per chain with **Cancel**, then a line such as "Penny: 262 offers ✓ · Aldi Nord: 411 offers, 9 regular prices ✓ · Rewe: not available (prices by hand)". The first tap on a device asks once: it lists the websites, how much is read (offers about 1-4 MB per chain and week, regular prices about 0.2-2 MB per chain, about 12 MB per chain when many list items need one; with several chains, add them up) and what is sent. **Fristo** gives the permanent prices of your market (about 20 drinks: waters, beers, lemonades; "Auf Dauer günstig") as regular prices and the "Highlights" of the month (a wine and a spirit) as offers; weekly offers of the market are not read. Fristo names its drinks by brand and variety only ("SilberQuelle Naturell", without a word like "mineral water"), so a list item such as "Mineralwasser" does not find them; write the brand or the variety to get a price. The deposit is not part of the price: the plan shows it apart ("+ 2,40 € Pfand" for one crate; for two crates "+ 4,80 € Pfand"). Names are shown as Fristo writes them; some waters are only called by brand and variant ("SilberQuelle Naturell"), and an item "Mineralwasser" does not find those yet. A banner says when the offers are from a past week ("Offers of 30 Nov–6 Dec · new week since Monday"). In the menu **⋯** next to the button, **Fetch again** fetches everything again, also what is fresh. A Penny market that is no longer in Penny's store list is noted in Penny's prices note and the next store of the chain in your table (the nearest one with a Penny number) is tried in the same run; for 7 days neither the automatic fetch nor a plain tap reads Penny's list of about 4 MB again for the first one. Only when no store with a Penny number is left, the bar names the chain ("the markets are not in the chain's list any more") and says to add a store of the chain with **Find stores**, and the run line says "its markets are no longer listed, skipped"; **Fetch again** checks the list. Until you have switched from the notes of the beta (see **Switch to prices per chain** below), a chain that still has a note per store is not fetched: the line says "please switch to prices per chain first" and nothing is written. A chain that refuses is shown as not available; the earlier prices stay (nothing of that chain's run is written) and nothing is retried with other headers. A run you cancel, or that ends by a timeout or a limit, keeps what it read but does not count as a fetch of the offers: the next tap reads them again. If the connection is lost while the regular prices are read, the offers stay and the regular prices are asked again next time. "Not this product" on a plan line makes the next fetch look for another product for that item. A fetch happens when you tap **Fetch prices**, or, if you left the box in the first-run notice ticked, when you open the shopping plan with the button **Plan** on the shopping list and the prices are older than 1 day: then each chain is asked at most once a day and only when something is due (this week's offers when the offer week changed, regular prices for list items that have none younger than 30 days), at most about 4 MB of regular prices per chain and day, not while you are offline and not for 7 days after a chain refused or its page changed. Back and Esc never start it, nor does anything at start-up, on a timer or in the background. The box stays next to the button (**Fetch prices automatically when I open the shopping plan**) and is also in the settings under **Shopping list and stores** (**Fetch prices when I open the shopping plan**); untick it or set it to Off to stop. The choice is kept on this device only, and a device that confirmed the notice before the box existed fetches nothing by itself until you tick it (the box or the setting; switching it on later is your own choice).
- **Lidl flyer.** Lidl publishes its offers only as a weekly flyer (a PDF of about 70 MB). **Find stores** finds a Lidl store by town ("Köln"; a postcode alone is not enough, the town is needed) and writes it as a row of the table **Branches**; the offer region of the chosen store is kept in Lidl's prices note (the line `regions:`, one entry per store, so each Lidl store of your table has its flyer region, also the ones that were not fetched yet). Lidl has a button of its own, **Fetch the Lidl flyer**, next to **Fetch prices**; **Fetch prices** and the automatic fetch skip it. The tap first reads how big this week's flyer is (two small requests, nothing big) and asks (the size the flyer states, that the file is not saved anywhere, the hosts, what is sent) and starts only after your yes. The download shows its seconds and has **Cancel**, which only stops the waiting: the transfer can finish in the background, so do it on Wi-Fi. After 180 seconds the bar says that the download takes longer and keeps running; it is waited for until 600 seconds after it started (a file that arrives in that time is read, a later one is thrown away unread); then the plugin reads the flyer's text on your device, keeps the offers whose price fits the printed price per kilo or litre (and fresh produce with an origin line), shows "Lidl: 159 offers, 280 rows not taken over", and throws the PDF away. A "Mit Lidl Plus" price counts as an app price (like Penny's); a normal price printed next to it is the price without the app. Once per week and region: a second tap in the same week downloads nothing, and a flyer that was read but gave no usable offers is not loaded again by every tap either. Per flyer file and day, one download that delivers the file counts: if a transfer ended without the file (the connection was lost), one more try is allowed that day and the question says "up to 2 downloads", never two at once; a refusal by Lidl or a file over the size limit is not tried again that day. A flyer that states no size, one over the limit or one that arrived today is named before any question, and nothing is downloaded. A flyer that was read and whose offers are in the note is not loaded again that week, so there is no button then. The button **Read the flyer again** appears instead of the first one only when this week's flyer was read and no usable offers were taken from it, from the next day on (not on the day it was read); it asks the same question and then downloads the flyer anew. There is never a second big button; in a new week only **Fetch the Lidl flyer** is shown. Lidl is one chain with one market and so one offer region and one flyer: with Lidl stores in two regions the one nearest to your place (or the first in the table) decides the region, and the other is not read. If you tap again while an earlier download still runs in the background (after Cancel or the 600 seconds), nothing is started on top of it; the line says that the first download is still running and to wait. **On a phone or tablet Lidl is offered too:** the question adds "Needs a lot of memory (about 0.5 GB). More reliable on a computer. Use Wi-Fi." and the download still starts only after your yes. The button is about Lidl as a whole; a flyer that is read already is not fetched again. Lidl has no regular prices; between flyers (a Sunday) the last offers stay until the new week.
- **Switch to prices per chain.** If you used an earlier beta, your stores with a chain and the notes `Preise/<Store>.md` per store are switched over once: a banner **Switch to prices per chain** appears on Stores & prices and on the shopping plan while something waits. Tap it and a list shows what changes before anything is written: the stores that become rows of the table **Branches** (with a market number they are `yes`, without one `auto`), the sections that lose their `Chain`, `Market`, `Region` and `Prices` lines (your tips, places, distances and own text stay), the notes per store of one chain that merge into the chain's note (the newest price of a product wins, remembered "not found" items are kept, the offers come from the newest fetch, a running pause after a refusal stays), the notes that go to your trash after the merged note was written and read back, damaged notes with the prices that are rescued, conflicting product choices (the later row counts), and how many hand prices and choices name a store of a chain (they stay as they are and count for the chain). Nothing is merged or deleted that is not on the list; a note without the plugin's marker is never touched. A note that cannot be trashed stays in the folder and blocks nothing. Switching twice changes nothing the second time. Where two Lidl or Penny stores of your table stand in different regions, the region of each goes into the chain's note. A store section whose market is a row of the table already stays a name of its chain as a row without a market number, so a hand price or a choice with that name still counts for the chain. Until you have switched, a chain with an old note is not fetched, the Lidl button says so before it asks for anything, and the plan does not use the prices fetched into the old notes (they come back after the switch). If a note could not be moved to the trash, a quiet line with **Try again** stays instead of the banner. If the notes changed since the list was shown (a sync), nothing more is changed and the list is shown again.
- **Settings** (Settings → **Shopping list and stores**): stores per plan (1 to 8, default 3), app-only prices (on) and the days after which a regular price is marked old (90); under **More settings** at the end of the page: cost per extra store (2 EUR) and cost per km (0.30 EUR).
- **Empty:** without stores or prices, or when nothing on the list has a price that fits today, the page says so and leads to **Stores & prices**. Your choice of kind and stores stays while you look there.

### Loyalty cards

Your loyalty cards for the till, so the card is always on your phone. Open them with **Loyalty cards** at the top of the shopping list, or from **Settings** → **Shopping list and stores**.

- **Add a card:** **Add card**, then a name, the type and the number. Types: **EAN-13**, **EAN-8** and **Code 128** are barcodes (PAYBACK, Kaufland and most others use one of them; the number under the barcode on your card tells which: 13 digits is EAN-13, 8 digits EAN-8). **App only** is for programs whose code changes in their app (for example REWE or PENNY): the card then says "Open the … app". A photo of the card is optional and can be the only thing a card has; **Choose photo** takes it from your camera or gallery and saves it in your vault's attachment folder when you save. Two cards cannot have the same name; names that differ only in capital letters, accents or punctuation (for example "Café Müller" and "Cafe-Muller") count as the same name.
- **At the till:** tap a card. It fills the screen on white with the barcode large and centred and the number in clear text under it (or the photo, or the app hint). **Esc** or the cross closes it. A card that has both a number and a photo has a button to switch. The plugin cannot raise the screen brightness; do that yourself if the scanner struggles.
- **A wrong number:** if the number does not fit the type (wrong length or check digit), the card shows the digits in large type at once with a small line saying why, so the cashier can type them. The dialog warns about it while you type.
- **Change or delete:** the pencil opens the dialog. Saving changes only the lines you changed; everything else in your note stays as it is. **Delete card** removes the card's whole section from the note, including lines you wrote in it, and says how many lines of yours that is before it asks you to confirm. If the card was changed in the note (for example by sync) while the dialog was open, nothing is overwritten: the dialog loads the card again and you try once more. A photo file stays in your vault; a photo you picked but did not save is removed again.
- **Where it is kept:** in a note, by default `Kundenkarten.md` or `Loyalty cards.md` next to your shopping list (an existing note of that name is used only if it has cards: `Number:`, `Type:` or picture lines; a note the plugin makes is remembered in the setting), one `## <Card>` section each with `- Number:`, `- Type:` and a picture link. You can edit the note by hand; the plugin changes only the card you save and nothing else in the note. It never reads, writes or shows a PIN or password: do not put one in the note.
- **Warning:** the note and the photos **sync like every note**. If your vault is in a public git repository or a shared folder, others can see your card numbers. A card number is printed on the card and shown to every cashier, so the risk is small (someone could collect points on it), but keep the vault private. Nothing is sent over the network.

## Meal plan

Open **Meal plan** from the sidebar (**Shopping & planning**).

- **Plan a recipe:** **Plan** on a recipe page, or the add button of a day on the plan page. Choose the day and the servings.
- **On the page:** a week with a card per planned recipe. Change servings, move to another day, remove, or cook from the card. Arrows switch weeks; **This week** comes back.
- **Shopping:** **Add these days to the shopping list** adds the shown days. The command **Meal plan: next 7 days to the shopping list** does it for the next week.
- **Calendar:** **As calendar file** (or the command **Export meal plan as calendar file (.ics)**) writes an `.ics` file next to the plan note. Import it into your calendar app or share it. It is a snapshot, not a live link.
- **A plain note:** the plan is a Markdown note (`Wochenplan.md` or `Meal plan.md` by default, Settings → **Meal plan**).

The shopping list and the meal plan keep their file: once a note exists, changing a language never switches to another file.

## What can I cook?

You are about to cook and do not want to go shopping first? Open **What can I cook?** from the sidebar (**Shopping & planning**) and write or dictate what you have at the moment, in your own words: "I still have some tomatoes, half a pack of spaghetti and cream" or just "tomatoes, onions, pasta, cream". On a phone, use the microphone of the keyboard.

- **Understood:** under the field, the items Better Cooking read out of your text are shown as chips ("Understood: tomatoes · spaghetti · cream"). Commas, new lines, "and", "&" and "+" separate the items, and "with" ends one ("Tortellini with spinach" is "Tortellini", a miss is better than a wrong "there"); amounts, packaging ("a pack of", "a can"), small words ("I still have", "some", "half") and where it is ("in the fridge") are left out; plural and singular are the same. A typo in a longer word is corrected only when it can be one word of your own recipes and no other. What you say you do not have, need or want to buy, or that is gone ("no eggs", "ich brauche Milch", "Eier und Milch sind alle", "the rice is gone") is never counted as there, up to the next "but"/"aber"; what you only want to cook ("I want to make lasagna") is no item. A chip that is wrong goes away with its cross.
- **Read with my AI:** with the **Own AI** setting (see Setup), a button sends your text to that AI after your click and takes its list of ingredients instead of the chips (it is not asked for recipes, and nothing is written). Without the click the text stays on your device. A line under the button says what your AI read differently from the plugin ("Your AI found 2 more ingredients: egg, butter" or "Your AI reads the same as the plugin"), and the chips it added are marked **+ AI**. The AI keeps the names in the language of your text (it does not translate; for a mixed or unclear text it uses the language of your notes). The button is prominent only when the plugin's own reading of the text, once you stop typing, finds nothing or little; otherwise it is a quiet link (never prominent for an empty field). On an empty field it asks you to write down what you have. Pasting the same text again keeps the AI's reading; if the text really changes (also only its spelling), the page says so and is back to the reading without AI, and that note stays until you read again or clear the field. Only the ideas from your AI are kept when just the spelling of the chips changes ("Tomaten" to "Tomate").

- **Results:** your recipes that have something you have, the ones missing least first (what you can cook now comes first), with "3 of 5 ingredients there" and what is missing. A tap on the title opens the recipe. The first 30 are shown.
- **What counts as there:** salt, pepper, water and cooking oil (olive oil, rapeseed oil and the like, not sesame or coconut oil); lines marked optional ("optional", "nach Belieben", "to taste") and optional groups never count as missing. A line with alternatives ("fresh yeast or dry yeast") is there when one of them is; a line with two ingredients ("butter and sugar") only when both are.
- **When in doubt, not there:** a line counted as there is not bought, so the page compares carefully, like the shopping list. "Tomatoes" covers "chopped tomatoes" and "cherry tomatoes", "flour" covers "wheat flour" and the other way round, "cream" covers "whipping cream". But a different kind stays different: "flour" is no "spelt flour", "milk" no "coconut milk", "cream" no "sour cream", "tomatoes" no "tomato paste", "Lauch" no "Knoblauch". German is compared with German and English with English.
- **Shopping:** **Put what is missing on the shopping list** adds the recipe's ingredients for the servings it is written for, without what you have, the basics and the optional lines. Changing what you typed offers it again.
- **Ideas from your AI:** with the **Own AI** setting, a section below the results offers **Suggest recipes**. After your click your AI gets the ingredients shown as chips (not your text) and the language of your notes, and suggests three recipe ideas that mainly use what you have (it may add a few common basics). Each idea shows a title, one line, what it uses from your list and what is missing. **More suggestions** asks for three more and tells the AI which titles it already gave. **Save as recipe** asks your AI for the full recipe and creates a normal recipe note (status "To try", no source address, "Suggested by your AI" on the recipe page); the note opens. It is an idea of an AI, not a tested recipe: check amounts and times.
  - **A picture for the recipe:** the note gets a cover picture, made in this order. (1) If your AI provider can make pictures (OpenAI, Google Gemini with a paid key), your AI makes one with the same key, at the same time as the recipe. That costs a few cents per picture (about 1 to 4 on OpenAI), so Better Cooking asks once before the first one and remembers your answer; change it in Settings, **AI and import**, **Pictures from your AI** (and **Image model** if you want another model). When the AI provider or its address changes (also if you type another address, or it arrives from another device), the question is asked again and the old image model is ignored, because price and model belong to the provider. (2) Without that, or if it fails, a freely licensed photo from Openverse is searched with an English term your AI wrote (switch off with **Look for a free photo**). (3) If nothing fits, the recipe gets a drawing of its kind of dish (soup, pasta, salad, baking, bread, meat, fish, vegetables, dessert, breakfast). A line under the picture says where it comes from: made by your AI, the photo's author and licence with links, or the built-in drawing. The recipe page shows it small over the lower edge of the picture (under it on a phone or in a narrow pane); you can edit or delete the line in the note. A translation keeps the line. Pictures from your AI are not photos of a real dish.
- **Private:** nothing is saved. Nothing leaves your device unless you press **Read with my AI**, **Suggest recipes**, **More suggestions** or **Save as recipe** (which can also request a picture, see above).

## Share and print

**Share** on the recipe page offers **Copy as text** (for messengers and email), **Print or save as PDF** (desktop, opens the print dialog, choose "Save as PDF" there) and **Share via …** (the share menu of your device). All of them use the servings you set, for people without Obsidian.

## Translate

**⋯ → Translate** asks your own AI to translate the recipe into a language you choose. The result is a new note linked to the original; amounts and times stay. Switch between languages with the language buttons on the recipe page. Translations are not changed by edits of the original or by improvements: open and edit them one by one. Deleting a recipe offers to delete its translations too. This needs the **Own AI** setting and sends the whole recipe to that AI after your click.

## What is new after an update

After an update with news, a short hint appears at the top of the overview: "Better Cooking 1.1.0: what's new". **Show** lists the highlights of every version since the last one you saw, with a link to the full changelog on GitHub (it opens only when you click it). Closing the hint or the list remembers the version on this device (per vault and device), so you see it once per device. A beta counts as its release, so the final release shows nothing again. A new installation shows no hint. While the [first-start guide](#first-start) is due, the hint waits and comes once you have left the guide. The texts ship with the plugin; nothing is loaded from the internet. Turn the hint off under **Show what's new after updates** in the settings; the command **Show what's new** in the command palette always opens the list.

## Settings

All options are on the page **Settings** in the view, sorted into categories, each with a line in plain words; on a phone tap a category to open it and the arrow to go back. Changes apply at once (a text is saved when you leave the field). Obsidian's Settings → Better Cooking shows the same options and the same values, so you can use either. Secrets (Claude token, GitHub token, AI key) are typed once and never shown again; the page only says whether one is saved. Some rows only appear when they matter: **Instant first version from the post** when Claude or GitHub is set up, **Sync during an import** when one of them is set up or an import is open, **Open imports** when imports are remembered.

| Category                                       | Settings in it                                                                                                                                                                                                                                                   |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AI and import**                              | Change AI, Change how recipes come in (guided); Read recipe websites in the plugin, Processor, Instant first version, Claude token, Routine ID, GitHub token, Repository, Open imports, Sync during an import, Provider, Address, Model, AI key, Test connection |
| **Recipe folder and notes**                    | Change recipe folder (guided); Language of new notes, Own field names, Extra properties                                                                                                                                                                          |
| **Shopping list and stores**                   | Shopping list, Cards note, Stores, Stores note, Stores & prices                                                                                                                                                                                                  |
| **Meal plan**                                  | Meal plan                                                                                                                                                                                                                                                        |
| **Fetch prices when I open the shopping plan** | Per device. On: opening the plan with **Plan** fetches prices by itself, at most once a day per chain and only when something is due (works after you confirmed the notice of **Fetch prices**). Off: only the button fetches.                                   |
| **Cooking mode and timers**                    | Timer volume                                                                                                                                                                                                                                                     |
| **Look and language**                          | Language, Appearance, Colors                                                                                                                                                                                                                                     |
| **Advanced**                                   | Open on startup, Show what's new after updates, First-start guide (Run the setup again)                                                                                                                                                                          |

| Setting                                 | What it does                                                                                                                                                                                                |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Language**                            | Language of the view and settings: Automatic (like Obsidian), Deutsch, English. Command names change after a restart.                                                                                       |
| **Recipe folder**                       | Folder with your recipe notes (default `Recipes`).                                                                                                                                                          |
| **Appearance**                          | Automatic, Light or Dark.                                                                                                                                                                                   |
| **Colors**                              | Better Cooking (default, adjustable with the Style Settings plugin), Calm, or Obsidian theme.                                                                                                               |
| **Show what's new after updates**       | On (default): after an update with news, a hint at the top of the overview, once. The command **Show what's new** opens the list at any time.                                                               |
| **Open on startup**                     | Opens the recipe view when Obsidian starts.                                                                                                                                                                 |
| **First-start guide**                   | The button **Run the setup again** opens the first-start guide again (also the command **Run the setup again**). See [First start](#first-start).                                                           |
| **Language of new notes**               | Language of field names, status values and headings that the plugin writes, and of the shopping list and the plan: like the interface, German or English. Both are always read.                             |
| **Own field names**                     | Maps a field to a name you already use, one `fieldId: name` per line, for example `category: tags`.                                                                                                         |
| **Shopping list**                       | Path of the shopping list note. Empty: automatic (an existing default note is kept).                                                                                                                        |
| **Stores**                              | One line per store with words, to sort new shopping list items into sections.                                                                                                                               |
| **Cards note**                          | Path of the note that holds your loyalty cards. Empty: automatic (`Kundenkarten.md` or `Loyalty cards.md`). It syncs like every note: in a public git repository or a shared folder others see the numbers. |
| **Meal plan**                           | Path of the meal plan note. Empty: automatic.                                                                                                                                                               |
| **Read recipe websites in the plugin**  | On (default): websites with recipe data are read by the plugin, without AI or account. Off: they go to your processor if one is set up. Always on with the processor None.                                  |
| **Extra properties**                    | Lines `name: value` added to the frontmatter of every note the plugin creates, for example `context: private`.                                                                                              |
| **Processor**                           | Which service reads imports: Automatic, None (import without AI), Claude, GitHub Action, Own AI. See [Processors](#processors).                                                                             |
| **Instant first version from the post** | Write a first version from a social media post at once, then improve it with Claude or GitHub. Only shown when one of them is set up.                                                                       |
| **Claude token**                        | API token of your scheduled task. May only start that task. Stored in the device's secret storage.                                                                                                          |
| **Routine ID**                          | ID of your scheduled task (`trig_…`), not a secret.                                                                                                                                                         |
| **GitHub token**                        | Fine-grained token for your vault repository only, permission "Actions: Read and write". Stored in the device's secret storage.                                                                             |
| **Repository**                          | `owner/name` of your vault repository.                                                                                                                                                                      |
| **Open imports**                        | Shown when imports are remembered; **Remove all** forgets them.                                                                                                                                             |
| **Sync during an import**               | Lets Better Cooking ask Obsidian Git to pull while an import by Claude or GitHub waits. Applies to all devices.                                                                                             |
| **Timer volume**                        | Off, Quiet, Normal or Loud, per device. **Play the gong** tries it.                                                                                                                                         |
| **Provider**                            | Own AI: a preset (OpenAI, Anthropic, Google Gemini, Mistral, OpenRouter, Groq, Cohere, Ollama, LM Studio) or Other; fills in address and model.                                                             |
| **Address**                             | Own AI: empty means the provider's default; for your own server for example `http://localhost:11434/v1`.                                                                                                    |
| **Model**                               | Own AI: name of the model at the provider.                                                                                                                                                                  |
| **AI key**                              | Own AI: your key, stored on this device only. Leave empty for your own server without a key.                                                                                                                |
| **Test connection**                     | Own AI: sends one tiny request to the address above, only when you click, and says whether it works.                                                                                                        |

Tokens and keys are entered once per device. They are not synced and are only sent to the service they belong to (the AI key only to the address it was saved for).

## Setting up your own AI

Settings → **AI and import**:

1. Choose your **Provider**. Better Cooking fills in the address and suggests a model; both stay editable below. Under the list it says whether the provider needs a key, with a link to where you get one (the link opens only when you click it). Choosing another provider replaces address and model with that provider's suggestion (your own entries are kept only under "Other / own server"). The key is bound to the provider it was saved for (address and scheme; a key saved by an older version is bound to the address in your settings, or you are asked to confirm it with **Confirm** if a provider was already chosen or the key looks like another provider's; update Better Cooking on all your devices, because older versions send the key to whatever address is in the settings): after a switch, Better Cooking does not send the old key to the new provider; the settings and the test ask you for the new key. Providers with a local server (Ollama, LM Studio) need no key and no account, only the program running on your computer.
2. Paste your **AI key** (not for a local server). It is stored on this device only.
3. Click **Test connection**. It sends one tiny request, no recipe, and answers in plain words: works; key rejected; model unknown at this provider; address not found or not reachable; the AI answered but not with JSON (try another model). Nothing is sent before you click.
4. Choose **Own AI** under **Processor** (or leave **Automatic**, which uses it if nothing else is set up).

The suggested models are cheap, current models that answer JSON reliably; providers rename them from time to time, so if the test says the model is unknown, look up the current name at your provider. "Other / own server" is for any server or proxy with an Anthropic or OpenAI-compatible interface; with it you also see the kind of interface. On a phone or tablet, `localhost` is the device itself, so a local server there needs your computer's address. With LM Studio, enter the name of the model you loaded. Small local models may chat instead of answering with JSON; the test tells you.

Free use depends on the provider and changes often; check its terms. The OpenRouter preset suggests a free model (ending in `:free`): free models allow few requests (at the time of writing 50 a day), OpenRouter replaces them now and then, and depending on your OpenRouter privacy settings a free model may need you to allow providers that keep or train on prompts; if the test reports an error about a data policy, change that setting or pick a paid model. Cohere's trial key is free with a monthly limit. Models that only accept their default temperature (reasoning models) work: Better Cooking sends the request once more without it.

Settings saved before presets existed keep working: the provider is recognised from the interface type and the address, or shown as Other.

## Privacy, network and costs

Better Cooking works fully offline. It uses the network only after an action from you: an import (loading the page or post you pasted and its cover image, or sending the text to your AI, Claude or GitHub), **Fetch again**, feedback, **Translate**, **Improve with …**, and **Pull now** (which runs the pull of Obsidian Git), plus the optional automatic pulls of **Sync during an import** while an import you started waits. It talks only to the addresses you gave or services you set up. There is no telemetry and no tracking. Keys and tokens live in Obsidian's secret storage, never in your vault. The complete list of what is loaded or sent and when is in the README section [Network use, accounts and privacy](../README.md#network-use-accounts-and-privacy).

Everything in the core (overview, search, recipe page, cooking mode, timers, shopping list, meal plan, editing, importing recipe websites and pasted text by rules) needs **no account and no payment**. Paid services are optional and always your own: Anthropic (Claude and its API), the GitHub Actions and Apify use of your routine or workflow, and any AI provider you connect can charge you. A run of an improvement can use up quota. The plugin never calls them on its own.

## Troubleshooting and FAQ

**The recipe does not arrive after an import with Claude or GitHub.**
It travels through Git, so it needs your sync. Press **Pull now** on the card (needs Obsidian Git), or sync your vault. Look at **View run** to see whether the run itself failed. A run takes 2 to 5 minutes. After 20 minutes the import is marked failed; **Retry** starts it again. If Claude says the routine is turned off, turn it on in Claude Code; if the server turns it off again, usage credit is missing.

**"Update your workflow to the 0.9 contract."**
Your GitHub workflow is older than the plugin and does not know the inputs for improvements and feedback. Update the workflow file as described in [import-contract.md](import-contract.md).

**An Instagram post cannot be read.**
Instagram answers only requests that look like a mobile browser, and not always. The plugin then says the post gave no readable text. Copy the caption and paste it into the import dialog. If the recipe is in the video or behind a link in the profile, the dialog says so; open that link and import the page, or use a processor.

**"No recipe data found" for a website.**
The page has no recipe data or blocks automated requests. Paste the recipe text instead, or set up a processor (Settings → Processor).

**A card says "Waiting for …" or "Improvement for …".**
See [Cards for an improvement without a recipe](#cards-for-an-improvement-without-a-recipe). Usually: sync the device that started the import, or use **View and apply**.

**The recipe says "still open" or "Being improved" for a long time.**
The improvement did not arrive in 20 minutes. The first version stays and is fully usable. The recipe page says "No improvement arrived" with **Retry**; **View run** (on the card or line while it runs) shows what the processor did.

**"The note changed in the meantime."**
Two things changed the same note, for example sync and the editor. Nothing was written. Open the dialog again; the editor lets you choose per part.

**My recipe has a number added to its file name ("Focaccia 2").**
A note with that name already existed. Better Cooking compares names without regard to case and Unicode form, because that is how Windows, macOS and iOS see them, and creates the note under a free name instead of overwriting. A recipe with the same source is reported as already saved before anything is created.

**The timer did not ring on my phone.**
On a phone it rings only while Obsidian is open and the screen is on. See [Timers](#timers). Check **Timer volume** and the silent switch.

**No sound on the desktop.**
Check **Timer volume** and try **Play the gong**. Click once in the view first: browsers only play sound after an interaction.

**BRAT shows an older version than the newest release.**
BRAT installs the newest published release or pre-release. A draft release is invisible to it. Wait for the release to be published, then run **BRAT: Check for updates to all beta plugins**. To stay on a certain version, add the plugin with a frozen version in BRAT.

**Hand edits were overwritten.**
Notes imported before 0.9, or written by Claude or GitHub, have no fingerprint (a short code in the note that records what the import wrote, so the plugin can tell your edits from imported text), so the plugin cannot tell your edits from imported text. The review then selects everything and says so; the old version is in `Vorversionen` and **Undo** brings it back. Once the plugin has written the fingerprint (after the first applied improvement or **Fetch again**) your hand edits are protected.

**Which field names does the plugin use if my notes are in English or German?**
Both are read. New notes follow **Language of new notes**. See [recipe-format.md](recipe-format.md).

**How do I leave the beta or remove the plugin?**
Disable and uninstall it in Community plugins (with BRAT: remove it from the beta list first). Your recipe notes stay in your vault.

**Where do I report a problem?**
As an [issue](https://github.com/JakobBolenbach/better-cooking/issues) without private data (no tokens, no personal paths, no other people's recipes). Security problems: [SECURITY.md](../SECURITY.md).
