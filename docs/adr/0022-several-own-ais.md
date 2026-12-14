# 0022: Several own AIs, chosen at each AI action

- Status: Accepted (09.12.2026)
- Date: 2026-12-09
- Decided by: Jakob Bolenbach (owner decisions of 09.12.2026, issue #519: the principle, the release 1.4.0 and the choice remembered per action kind on the device); the other choices below are the Engineer's, taken as recommended where the owner was not asked (the cover picture uses the AI of the recipe text, at most 5 profiles)

## Context

The plugin knows one own AI (ADR 0005): `aiProvider`, `aiEndpoint`, `aiModel` and `aiPreset` in `data.json`, one key in Obsidian's secret storage (`better-cooking-ai-key`) that is bound to the origin of the address on this device (`src/aiKeyBinding.ts`, local storage, never in `data.json`), and the picture settings of ADR 0013 (`aiPictures`, `aiImageModel`, `aiPicturesFor`), which count only for the origin they were given for. `plugin.ai()` and `plugin.aiKey()` hand this one AI to every place that starts a request: the import of pasted text and of pages without recipe data, the social media import, "Fetch again" and its feedback, the translation, "What can I cook?" (reading the ingredients, the ideas, the cover picture of ADR 0013) and the receipt picture of ADR 0014 route 2 (`src/receiptVision.ts`).

**Owner decision of 09.12.2026 (issue #519):** more than one own AI can be set up at the same time (for example Gemini with a key and Anthropic with a key, or two models of one provider), and every AI action lets the user choose which one to use, with one as the default. This holds in general (import, translation, recipe ideas, pictures, receipt pictures), not only for receipts. Issue #505 (1.5.0, a fallback to the next AI on a used-up quota) builds on it.

Facts that shape the decision:

- A key is checked against the origin it was saved for; a settings change that arrives from another device must not send a key to another provider. This rule has to hold per AI.
- `data.json` is synced between devices, the secret storage and the local storage are not. A second device therefore gets the settings of an AI but not its key.
- `data.json` is merged three-way (`src/settingsMerge.ts`): plain keys as a whole, collections with an ID by item (`mergeItems`, as jobs).
- What an action needs differs: text only, a model that takes pictures (`visionSupport`, `src/aiVision.ts`), an images endpoint (`preset.image`, ADR 0013).

## Decisions

### 1. Data model

Options:

- A. A list of profiles in `data.json` (`aiProfiles`) and the id of the default (`aiDefault`); one secret per profile.
- B. Keep the flat keys for the first AI and add a list for the others. Two shapes for one thing; every place has to ask twice.
- C. Profiles in a note of the vault. A note syncs like a document and invites hand edits of an address next to a key; against the rule that settings live in `data.json`.

**Chosen: A.**

- `AiProfile` (`src/aiProfiles.ts`): `id` (stable, never shown, made once: 8 characters of `a-z0-9`, or the fixed `main` of the migration), `name` (shown to the user, plain text, at most 40 characters, unique), `preset`, `provider`, `endpoint`, `model`, and the picture settings of ADR 0013 (`pictures`, `imageModel`, `picturesFor`). The picture consent is per profile because the price and the endpoint are the provider's.
- Capabilities are not stored; they are derived (decision 4).
- **The key per profile** is in the secret storage under `better-cooking-ai-key-<id>` and bound to the origin of that profile's address exactly as today, in the local storage under `better-cooking-ai-key-host-<id>`. `keyUse` and `candidateKeyUse` stay as they are and are called per profile. A synced change of a profile's address makes its key `foreign` on this device, as now. The legacy rule of `keyUse` for an empty `preset` (bind a key silently from before presets) applies only to `main`; every other profile has a preset or needs the user's confirmation. Two profiles never share a key slot; for a second model of the same provider the edit page offers "Use the key of <other AI>", a click that copies the key into the new slot (only between profiles with the same origin).
- **The default:** `aiDefault` holds a profile id. Removing the default makes the first remaining profile the default.
- **Merge between devices:** `aiProfiles` is merged by `id` with `mergeItems` (two devices that add one profile each keep both), `aiDefault` as a plain key. A profile removed on one device falls away on the other. **A secret is never deleted because a synced `data.json` lost a profile** (a bad merge or an older device would cost the user a key that cannot be recovered): it is deleted only by the local click on "Remove" in the settings. The key of a profile that disappeared by sync stays as an orphan. **Limits after a merge:** more than 5 profiles or equal names are allowed to exist (nothing is dropped); "Add an AI" is blocked above the limit, and equal names are told apart in the list and the picker by the model or a number.
- **`data.json` is untrusted input.** `cleanAiProfiles` (`src/aiProfiles.ts`, as `cleanCoverUrls` in `src/migrate.ts`) keeps only well-formed profiles: an `id` matching `^([a-z0-9]{8}|main)$`, no duplicate ids, `provider` one of the two known values, `endpoint` passing `endpointValid`, text fields cut to length, picture mode one of the known values; at most 5 are kept on reading from disk (the merge result above is only transient on this device until the user removes one). A bad `aiDefault` falls back to the first profile.
- **Migration** (`migrateSettings`) runs only while the key `aiProfiles` is absent from the file: today's AI becomes the profile with the fixed id `main` and the name of its preset (or "My AI"), with the picture settings; the default is `main`. `main` keeps the secret id `better-cooking-ai-key` and the local storage key `better-cooking-ai-key-host`, so the saved key and its binding are not touched and **the user sees no change**. `aiProfiles: []` is written explicitly when the user removes the last AI (and clears the mirror below), so a removed AI cannot come back from the old flat keys. The profile is made if one of `aiPreset`, `aiEndpoint`, `aiModel` is set; a plugin start that finds a key at `better-cooking-ai-key` and no profile makes it too (the pure migration cannot see the secret storage), and only when `aiProfiles` is absent. New installations start with an empty list; the first-start guide writes the first profile.
- **Older devices.** For the 1.3.x lines and 1.4.x the profile `main` (not the default, because an older version reads the old key slot, which is `main`'s) is also written to the old flat keys, a mirror that is never read once `aiProfiles` exists. When `main` is removed the flat keys are cleared. An older device therefore has a working AI only while `main` exists; it has none otherwise, and the release notes say so. An edit of the flat keys on an older device is lost for the new version (it is not imported into `main`): the new version reads `aiProfiles` only; the release notes name it. Unknown keys survive an older version today (`renameKeys` in `src/migrate.ts` and the merge in `src/settingsMerge.ts` keep them), so `aiProfiles` is not dropped by it; the first pull request keeps a regression test for this.
- **A device without a key.** The profile is listed with "No key on this device" and a field for it. It is not offered at any action and is never used with another profile's key. If the default has no key here, an action uses the first profile that is ready and says which; with none ready the action shows the existing "AI not set up" message with the name of the default and a link to the settings. If the default has no key here and a profile is ready, the choice rule of decision 2 applies. Local servers that need no key (`aiKeyNeeded`) are ready without one.

### 2. Where the choice appears

Options:

- A. One global default, changed only in the settings. The simplest, but the user who has Gemini for text and Anthropic for receipt pictures goes to the settings for every switch.
- B. A compact "with: Gemini ▾" next to each AI button, the choice remembered per kind of action.
- C. The same, but the choice counts for one click only and is not remembered.
- D. A dialog before each AI request. Too heavy for a click that costs a cent.

**Chosen: B.**

- The picker sits directly beside the button that starts the request, so the user sees before the click which AI will get the data. Where a page has two actions of one kind it stands once, at the first of them, and the other names the chosen AI in its sentence (see "Owner finding on 1.4.0-beta.1"). The receipt box already names the provider before the click (ADR 0014); there the picker replaces the fixed name.
- Kinds: `import` (pasted text, page without recipe data, social media caption, "Fetch again", feedback), `translate`, `cook` (reading the ingredients, the ideas, the cover picture), `receipt`. The last choice per kind is kept **per device in the local storage**, not in `data.json`, so syncing does not move a choice that belongs to a screen on this device. The choice is one JSON object per kind in the local storage key `better-cooking-ai-choice` (named in `LOCAL_KEYS`, `src/localKeys.ts`, with `AI_KEY_HOST_STORAGE` and the per-profile binding keys). Without a remembered choice, or when the remembered profile is gone, not ready or cannot do the kind, the default is used.
- **With one profile set up, no picker is shown**; the screens look as today. With several, the picker lists those that fit the kind (decision 4); if only one of them fits, a fixed line "with: X" is shown instead of a list. With none, the existing messages stand.
- The picker is one component (`src/ui/aiPicker.tsx`) with one pure choice function (`src/aiChoice.ts`), so the rule exists once.
- Actions without a button that today use the AI when it is available (the website import with the processor "auto", the social media import) use the remembered `import` choice or the default. Nothing starts by itself; the click that starts the action is the one that counts.
- The cover picture of a saved idea (ADR 0013) is made by the same profile as the recipe text of that click: the rule "same address, same key" stands. If that profile cannot make pictures, step 2 of ADR 0013 (Openverse) runs as before.

### 3. Settings UI

- The category "AI" shows a list "My AIs": one row per profile with its name, preset and model, a mark for the default and a status (key saved, no key on this device, key rejected after a test), and the buttons Edit, Set as default, Test connection and Remove (with a confirmation; it also removes the key and its binding on this device, and only this click deletes a key, see decision 1). Below the list: "Add an AI".
- **Add and Edit open the existing flow for that profile:** the preset list, the fields filled by the preset (provider, address, model), the key field with its notices, the connection test, and, where the preset can, the picture settings of ADR 0013. Nothing of the preset flow is rebuilt; its rows are drawn for a profile instead of for the flat keys (`src/settingsSpecsImport.ts` takes a profile).
- A name is suggested from the preset ("Google Gemini"); a second profile of the same preset gets the model added ("Google Gemini (flash-lite)").
- **Limit: at most 5 profiles.** More makes the picker and the list long, and every one is a key in the secret storage; nobody on a free tier needs more than a handful. The limit is a constant that a later ADR can raise.
- The first-start guide still sets up one AI and writes it as the first profile.

### 4. Capabilities and the filter

- Derived on demand, never stored: `ready` (valid address, key present and bound, or no key needed), `vision` (`visionSupport` of the profile: `yes`, `no`, `unknown`), `pictures` (the preset has `image` and the picture mode is not `off`).
- An action says what it needs and gets the matching profiles in the order of the list, the default first:

| Kind        | Needs                                                            |
| ----------- | ---------------------------------------------------------------- |
| `import`    | ready                                                            |
| `translate` | ready                                                            |
| `cook`      | ready (the cover picture is a bonus, see decision 2)             |
| `receipt`   | ready and `vision` not `no`; `unknown` is listed with "not sure" |

- A profile that does not fit is not in the picker. If the user's default does not fit (a text-only model for a receipt picture), the first that fits is preselected and a line says why the default was not used (the line of decision 2 if only one fits). With none that fits, the existing message appears (for receipts: the model takes no pictures, ADR 0014).

### 5. What #505 adds later, and what this ADR leaves out

#505 (1.5.0) builds on the list: the order of the profiles or a flag per profile says which comes next when a request fails with a used-up quota (HTTP 429, `RESOURCE_EXHAUSTED`); one try with the next fitting profile, the user sees which one answered; a message that names the quota; lighter requests for free models. It needs from this ADR only the profile ids, the per-profile key and the filter of decision 4.

Left out here: any fallback or retry, quota messages, an automatic choice of the AI by the kind of task, cost or usage counters, a second profile used in parallel to compare answers, a separate AI for pictures, sharing keys between devices (the secret storage stays per device), and any change of the requests themselves (prompts, limits, answer reading).

### 6. Privacy and network

Nothing new is sent. A request goes to the address of the chosen profile with that profile's key, and to no other profile; the origin binding of a key stays the barrier against a synced address. No account, no service and no request is added; the connection test stays a click per profile. `data.json` gains profile names, presets, addresses and models, never a key. The README entry "Own AI" and the entries for translation, "What can I cook?" and receipts change from "the AI you configured" to "the AI you chose for that action, out of those you set up", and say that only the chosen one gets the data. `docs/architecture.md` gets the new fields (`aiProfiles`, `aiDefault`; the old keys as a mirror), the secret and local storage names, and a row per new file.

## Consequences

- One AI keeps working with no step for the user, and its key is not re-entered.
- Every place that starts a request now has a choice to make; one function and one component carry it, so a new AI action cannot forget it (a test lists every `aiRequest` caller by kind).
- `data.json` grows by a short list; the merge by id keeps profiles added on two devices.
- A second device shows a profile it cannot use until the key is entered there; this is the same as a missing key today, but now visible per profile.
- The settings code that was written for flat keys (`settingsSpecsImport.ts`, `settingsCategories.ts`, `setupService.ts`, `aiImage.ts`) is touched; this is the largest part of the work.
- Older versions on other devices see only `main`, through the mirror.
- `plugin.ai()` and `plugin.aiKey()` without a parameter are removed, so the type checker finds every caller. They are: `src/aiImport.ts:144` (`sendAi`), `src/aiTest.ts:44`, `src/receiptVision.ts:60`, `imageRequest` in `src/ideaCover.ts:49`, and the callers in `recipeImport.ts`, `socialStart.ts`, `refetchService.ts`, `feedbackService.ts`, `cookReader.ts`, `viewProps.ts` and `setupService.ts`.
- No new dependency.
- Amends: ADR 0005 (the setting is a list of AIs, not one), ADR 0013 (the picture settings are per profile) and ADR 0014 route 2 (the model for the receipt picture is chosen at the click). The three get their marker in the pull request of this ADR.

## Plan (small pull requests, each passes `pnpm check`)

0. **Make room:** move the AI methods out of `src/main.ts` (about 480 lines, budget about 400) into `src/aiService.ts` (`ai`, `aiKey`, `aiKeyUse`, `bindAiKey`, `testAi`, `aiAvailable`, `readHave`, the suggestions); no change of behaviour.
1. **Data model, no change for the user:** `src/aiProfiles.ts` (type, `cleanAiProfiles`, ids, secret and binding names, the pure filter of decision 4), `src/settings.ts`, `src/migrate.ts`, `src/settingsMerge.ts`, `src/settingsCategories.ts`, `src/localKeys.ts` (the new local keys); tests for migration (only with `aiProfiles` absent, `[]` stays), merge by id, the mirror of `main` only, untrusted files, and the regression test that an unknown key survives.
2. **Plugin reads the profiles:** `src/aiService.ts` (`ai(id)`, `aiKey(id)`, `aiProfiles()`, `bindAiKey(id, …)`, `testAi(id)`, the start-up case of a key without a profile, the meaning of `processorsReady` at `main.ts:358`, which asks whether any AI is ready), `src/aiImage.ts`, `src/recipeImport.ts` (lines 31 and 58-66, the picture settings per profile), `src/ideaCover.ts`, `src/aiImport.ts`, `src/aiTest.ts`, `src/receiptVision.ts`, `src/settingsStorePlugin.ts` (the key id and the binding, lines 23 and 41), `src/ui/setupAi.tsx` (line 97), `src/setupService.ts` (the guide writes profile 1). The default is used everywhere.
3. **Settings UI:** `src/settingsAi.ts`, new `src/settingsAiList.ts`, `src/settingsSpecsImport.ts`, `src/settingsSpec.ts`, `src/ui/settingsFields.tsx`, strings, tests; add, edit, remove, default, copy key, limit 5 (the clean-up of orphaned keys was dropped, see #572 below).
4. **The picker and the first actions:** `src/aiChoice.ts`, `src/ui/aiPicker.tsx`, wired into translation (`src/viewProps.ts`), "What can I cook?" (`src/cookReader.ts`, `src/ui/cookAiRead.tsx`, `src/ui/cookIdeas.tsx`) and the cover picture; README entries.
5. **The picker in the remaining actions:** the import page and the social media import (`src/recipeImport.ts`, `src/socialStart.ts`), "Fetch again" and feedback (`src/refetchService.ts`, `src/feedbackService.ts`), the receipt box (`src/ui/receiptAiBox.tsx`, `src/receiptVision.ts`); the test that every `aiRequest` caller has a kind.
6. **Docs and release notes** in each pull request above (`docs/architecture.md`, README, CHANGELOG, user guide, the release note on older devices).

Then #505 in 1.5.0.

## Decided on 09.12.2026

- **Owner:** the release is 1.4.0, not 1.3.0 (milestone of #519 and of the pull requests of the plan).
- **Owner:** the choice at an action is remembered per kind of action on the device (decision 2).
- **Engineer choices, not put to the owner:** the cover picture of a saved idea uses the same AI as the recipe text of that click, with no separate picture AI (decisions 1 and 2; ADR 0013 stays as it is); at most 5 profiles (decision 3).

## Engineer choices in the implementation (11.12.2026)

These choices were made while building plan steps 4 and 5. They do not change the decisions above.

- **Receipt pictures (decision 2):** the sentence before the click that names the recipient stays beside the picker and follows the choice, because the name of a profile is not the provider and the box must name the real recipient (provider and model).
- **Import (decision 2):** the picker stands beside **Fetch** as soon as the route can use the own AI (processor "Own AI", social media with the AI), instead of silently taking the remembered choice. With the processors Claude and GitHub, which do not use the own AI, there is no picker.
- **Fixed at the click (from #568):** the AI is fixed at the click, before any await. A chosen AI that is gone or not ready stops with a message and never redirects to another AI; the message is given only where the AI is needed (a page with recipe data is imported without it).
- **Saving an idea (from #568):** one click on **Save as recipe** uses the choice of its page, read at the click (the picker stands beside **Read with my AI**; the sentence in the ideas section names the chosen AI); text and cover picture come from that AI.

## Owner finding on 1.4.0-beta.1 (12.12.2026, #573)

On **What can I cook?** the picker stood twice (beside **Read with my AI** and in the ideas section) although both share one choice (kind `cook`). Now a page with two actions of one kind shows one picker, at the first action; the other actions name the chosen AI in their sentence ("sends the ingredients to X"). The decisions above do not change: the AI is still fixed at the click, and what is shown and what is sent never differ.

**Owner decision 12.12.2026 (#593):** one button. The two actions **Read with my AI** and **Suggest recipes** felt redundant, so **Read with my AI** is dropped: **Suggest recipes** sends the text (not only the chips) and the answer carries both the ingredients (they replace the chips; superseded by #624 below) and the ideas, in one request and one click. What the user took away goes with the text as "not at home" (superseded by #624 below). The page has one action of kind `cook` to start, the one picker stands beside it, and its sentence names the chosen AI and says that the text goes to it. The decisions above do not change: the AI is still fixed at the click, and what is shown and what is sent never differ.

**Owner decision 14.12.2026 (#624):** no chips. The "Understood" row, the crosses, the "Removed" line and the line about what the AI left out are removed, with and without an AI. The ingredients the AI read stay in its answer but are never shown as a list: they only mark what an idea uses (the idea cards check against them while the text is the one the AI read, and against the plugin's own reading after a change of the text; "More suggestions" adds to them). The recipes of the user are matched on the plugin's own reading of the text, not on the AI's list. Nothing is sent as "not at home" any more. The decisions above about the one action, the one picker and the AI fixed at the click do not change.

## Owner decision 12.12.2026 (#572)

- **No list of orphaned keys.** The list "Keys without an AI on this device" with a button "Remove" (decision 1, merge between devices) is not built and is dropped. A key of an AI that disappeared by sync stays in the secret storage, where Obsidian's own settings of the keychain show it, if it has such a place. Obsidian's secret storage appears to be shared by all vaults on a device, so a key without an AI here may belong to another vault.
- **"Remove" removes the key, also for the first AI.** The question before the removal is visible in the row of the AI (a sentence, "Remove {name} and its key", or "Remove {name}" when the AI has no key on this device, and "Cancel"; the same in the settings tab, where "Remove" at the key field asks too, "Remove the key of {name}"; Escape closes only the question). The first AI (`main`) uses the fixed slot `better-cooking-ai-key`, so its sentence, when a key is saved, adds that another vault with Better Cooking on this device may miss this key afterwards, too. The wording is careful because the documentation and a forum report differ on whether the storage is shared per vault or per device. The other AIs have their own slot per id and say nothing of other vaults.
