# Roadmap

An overview of where Better Cooking stands and what may come. Versions map to [milestones](https://github.com/JakobBolenbach/better-cooking/milestones); details live in the linked issues and in the [changelog](../CHANGELOG.md). Order and scope can change; nothing under "After 1.0" is a promise.

## Released

Up to 0.9.x beta releases through BRAT; since 1.0 listed in the Obsidian Community Directory (29.11.2026).

| Version            | Theme                 | What it brought                                                                                                                                                                                                                                                                                                                |
| ------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **0.5**            | Any vault             | Recipe folder, English or German notes and interface, website import without AI, own AI (Anthropic, OpenAI-compatible or local), shopping list with stores, meal plan with calendar export, sharing and PDF, translations, theme colors.                                                                                       |
| **0.6**            | Pages and fetch again | Fetch a recipe again, imports made for cooking mode, shopping list and meal plan as pages in the view, the same ingredient from several recipes as one line, one language setting, taps instead of swipes in cooking mode.                                                                                                     |
| **0.7**            | No AI vendor needed   | Social media posts without a processor ([ADR 0005](adr/0005-imports-without-an-ai-vendor.md)), offline rules for captions, faster arrival of processor imports (Obsidian Git pull while a job waits), `data.json` changes from other devices merged.                                                                           |
| **0.8**            | Timers and listing    | Timers that alert with sound and survive a restart, amount per recipe on the shopping list, safer graphics and page keys, license notices, English command IDs; cooking mode continues at the last step, recipe pages fit a phone.                                                                                             |
| **0.9**            | Your corrections      | Edit a recipe by hand (hand edits survive "Fetch again", [ADR 0006](adr/0006-hand-edits-and-the-import-fingerprint.md)), delete a recipe completely, feedback and fetch again with it, an instant first version of a social post that the processor improves later ([ADR 0007](adr/0007-improvements-arrive-as-proposals.md)). |
| **0.9.1 to 0.9.3** | Device tests          | Fixes from device tests, timers as a movable bubble, explicit ingredients per step ([ADR 0009](adr/0009-ingredients-per-step.md)) with much better guessing for older notes, how a recipe was read ([ADR 0008](adr/0008-record-how-a-recipe-was-read.md)), an honest "Pull now" button.                                        |
| **1.0 to 1.0.3**   | Community Directory   | Listed in the Obsidian Community Directory (29.11.2026): clear review dialog for improvements, undo after every apply, AGPL-3.0-or-later with a commercial license option ([ADR 0010](adr/0010-agpl-with-a-commercial-license-option.md)), release files with build provenance, findings of the directory scan cleaned up.     |

## 1.0: Community Directory (done, listed 29.11.2026)

Same functions as 0.9.3 plus the improvements work of #171, with documentation and the listing.

- Tested on desktop and phone, beta testers via BRAT (#4, done).
- README and listing screenshots (done), [user guide](user-guide.md) and [developer guide](developer-guide.md).
- Improvements after a first version: always asked from the processor, an "Improve with …" button, and a way out of a waiting proposal (#171, done, merged for 1.0).
- Release 1.0.0, preview scan and submission at community.obsidian.md, scan findings cleaned up in 1.0.1 to 1.0.3, public repository, private vulnerability reporting (#8, done). Before outside contributions are accepted: branch protection and contributor license agreement (#193).

## After 1.0

Ideas, one line each. The number is the place to discuss.

### Features for users

- Calendar integration for the meal plan, not only an exported file (#67).
- Shopping lists per store with price comparison; sections per store exist, prices do not (#12).
- Real phone timers that ring with a locked screen, through iOS Shortcuts or Android (#122).
- Step images from the video: a processor returns a still per step, shown under the steps (#172).
- PDF export on mobile without the print dialog (no issue yet).
- A model on the device as an optional companion plugin, desktop first, for imports without any vendor (#83).
- Processors hand their result to the plugin without Git, so vaults without Git work (#13).
- After sending a job, offer to push the changed note at once with Obsidian Git, so the note and the job travel together (#168).
- Web app and mobile app that reuse the pure modules (#16).

### Quality and technology

- A discarded improvement on another device is announced to the device that waits for it (#160).
- A review whose note lost its job ID no longer stays hidden and blocks feedback (#146).
- List notes use the shared name helper, so a name that differs only in case or Unicode form no longer fails (#150).
- One helper for the message of an exception instead of several copies (#151).
- Known technical debt: German section names and identifiers in places (see the end of [architecture.md](architecture.md)).
