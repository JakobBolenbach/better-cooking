# 0025: Sync across devices and sharing recipes

- Status: Proposed
- Date: 2026-12-12
- Decided by: open (owner). The owner's answers of 12.12.2026 are recorded below; the inventory (issue #546), the options and the plan are the Engineer's proposal
- Relates to: [ADR 0015](0015-folders-for-the-plugins-notes.md) (folders), [ADR 0014](0014-receipts-and-purchase-history.md) (one note per receipt, chosen for sync), [ADR 0022](0022-several-own-ais.md) (secrets per device), issue #231 (Git conflicts in `data.json`)

## Context

The plugin works well on one device. With two devices, and worse with two running at the same time, it gets messy. The inventory in issue #546 (read from the code on 10.12.2026) found:

- `data.json` mixes per-device settings (mode, palette, language, hints seen), shared preferences, shared coordination (`jobs`, about 25 writers), side data of a shared note (`listRecipes`, not rebuildable from the shopping list) and a cache (`coverUrls`). It is written as a whole object; a three-way merge (`src/settingsMerge.ts`) runs only when the plugin sees the change.
- With Git, two devices that append to `jobs` conflict before the plugin can merge (#231). A device that starts before its vault finished syncing prunes covers and list records of notes that have not arrived yet, and the merge spreads the removal.
- Notes are written with read-modify-write on one device; across devices the sync tool decides. The shopping list rewrites a merged line when a second recipe adds the same ingredient; the price tables are rewritten as a whole.

**Owner's answers of 12.12.2026:**

1. Sync today: **Git (GitHub)**, on PC and phone. Open to changing it, so that it runs cleanly and also works for the people the owner wants to share with, **at least for what concerns recipes**.
2. What went wrong: mostly the sync through GitHub: **conflicts all the time that have to be solved by hand**, tiring in the long run.
3. Household: **everyone may change everything**. Later, a permission model with a main owner of the vault who sets it up for the others is of interest (future).

**What the sync tools do (read 12.12.2026; sources at the end; prices as published then):**

| Tool                             | Devices                                                                                            | Conflicts                                                                                                                                                      | Sharing with others                                                                                           | Cost                                                                                                                      | Remarks                                                                                                                                       |
| -------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Obsidian Sync                    | Windows, macOS, Linux, Android, iOS                                                                | Markdown merged (diff-match-patch), or conflict files per device setting; other files: last change wins; plugin settings JSON merged key by key (local on top) | whole vaults only, up to 20 people, everyone may edit, no roles; every collaborator needs an own subscription | Standard 4 USD per user and month (yearly), 1 vault, 1 GB                                                                 | the officially supported way; community plugins may need a restart to take new settings                                                       |
| Relay (plugin, Yjs CRDT)         | desktop and mobile                                                                                 | edits merged live, also offline (CRDT)                                                                                                                         | **single folders**, live; roles (owner, member, reader) from the paid "Starter" plan                          | free up to 3 users with 2 devices each, Markdown and Canvas only (no pictures); "Hobby" 5 USD per month for up to 6 users | small company, version 0.8.x; cloud not end-to-end encrypted, server can be self-hosted; must not share a folder that another sync also syncs |
| Obsidian Git                     | desktop well, mobile "very unstable" (its author)                                                  | Git merge; conflicts by hand, or "ours/theirs" (drops the other side)                                                                                          | through the repository                                                                                        | free                                                                                                                      | the owner's pain today                                                                                                                        |
| Self-hosted LiveSync             | all                                                                                                | three-way merge of text and JSON                                                                                                                               | not documented                                                                                                | own server (CouchDB)                                                                                                      | too much for most users                                                                                                                       |
| Syncthing, iCloud, Remotely Save | partial (Android app discontinued; no iCloud on Android; Remotely Save without release since 2024) | conflict copies or "keep newer"                                                                                                                                | shared folders (Syncthing)                                                                                    | free                                                                                                                      | not recommended                                                                                                                               |

Two facts touch the plugin directly: `onExternalSettingsChange` exists since Obsidian 1.5.7 and is meant for changes by a sync service, but whether it fires on mobile or after a Git pull is not documented (a forum report of 2025 says it did not fire in one case); and the secret storage is documented as "keyed to the specific vault", while an open forum report of 29.08.2026 says it is shared by all vaults on mobile.

## Options

### A. Which sync the plugin supports and tests

1. **Obsidian Sync for the own devices**, and for sharing a **separate recipe vault** shared through Obsidian Sync. Officially supported, merges Markdown, no server. Costs per person; shares whole vaults only, so what is shared must live in its own vault; no roles yet.
2. **Relay for the shared recipe folder**, beside any sync for the rest of the vault (Obsidian Sync or Git, with the shared folder excluded there). Shares exactly a folder, merges live, roles available (paid). Young product of a small company; the free plan carries no pictures (recipe covers); the plugin must not depend on it.
3. **Git, made safer** (merge-friendly formats, `.gitattributes`). Free and the owner's setup today, but the mobile client stays unstable by its author's own words and conflicts stay a manual task.
4. **The plugin brings its own sync** (a CRDT such as Yjs or Automerge with accounts). The right model for a later app; for the plugin a server, accounts and a privacy story that ADR 0005 and the hard limits of AGENTS.md (no network the user did not start) do not allow now.

### B. What the plugin itself does, whatever the sync

This is needed for every option above; options A only decide what is tested and documented.

## Decision (proposed)

### Supported ways

- **Supported and tested: Obsidian Sync** (own devices and sharing a recipe vault) **and Relay** (sharing the recipe folder). Each gets a two-device test (two vaults, the same steps at the same time) before it is called supported, and a section in the user guide.
- **Works, not tested: Git** (Obsidian Git), iCloud, Syncthing, LiveSync. The user guide says what to expect (conflicts by hand with Git) and recommends Obsidian Sync or Relay for phones.
- **No own sync service in the plugin** (option A4). It stays the model for a later app, which gets its own ADR.

### Rules for the plugin's own data (B)

1. **Shared state lives in notes, per-device state on the device.** `data.json` keeps the shared preferences only. Per-device settings (mode, palette, language where it is per device, hints seen, the timer hint) move to local storage (`src/localKeys.ts`), as the device id and the fetch tries already are.
2. **`jobs` and `listRecipes` leave `data.json`** (#231): one small file per job in the plugin's folder (written by the device that started it, removed by it), and the list records as part of the shopping list note or one file per record. Two devices then never write the same line.
3. **Writes change only their own lines.** Read again before writing, change the lines that belong to the action, never rewrite a whole file from memory. Line formats with a stable id per entry where two devices may add at the same place (list lines, plan entries, attempts). Price tables: one line per product with a stable order, rewritten only where a value changed.
4. **Nothing is written at start-up**, and nothing is pruned from what a possibly lagging vault contains: a cover or a list record whose note is missing is kept until the note has been missing for a while (for example 7 days) on this device.
5. **Conflicts are recognized, not read as data.** Files with conflict names (`… (conflict …)`, `.sync-conflict-…`) and notes with Git conflict markers are not read as recipes, lists or receipts; a short hint names them. A `data.json` that does not parse is never replaced by defaults.
6. **External changes are picked up without relying on one event:** `onExternalSettingsChange` and the vault's modify events, plus a re-read before every write (already the rule for `data.json`).
7. **Secrets stay per device** (ADR 0022); every device enters its keys once. Nothing secret goes into a shared note.
8. **What is shared lives together.** The recipe folder of ADR 0015 holds everything a household shares, so that exactly this folder can be shared (Relay) or be its own vault (Obsidian Sync). Which notes belong to it is an owner point below.

### Staged plan

1. **Plugin hardening** (rules 1 to 6), in small pull requests, each with a two-vault test where it changes sync behavior; first #231 (`jobs` out of `data.json`) and rule 4, which cause the conflicts and lost records seen today.
2. **Two-device tests** with Obsidian Sync and Relay on real devices (the owner's PC and phone), and the user guide section "Several devices and sharing".
3. **Sharing:** the shared recipe folder (rule 8), tried by the owner with the people the owner wants to share with.
4. **Later:** roles (a main owner who sets rights) come from the sync tool (Relay's roles) for the plugin; an app with its own sync model gets its own ADR.

## Consequences

- The owner's own setup would change from Git to Obsidian Sync for the devices (about 4 USD a month), or to Git for the rest of the vault plus Relay for the recipe folder; the plugin does not force either.
- `data.json` gets smaller and calmer; older plugin versions on another device still write the whole file, so the move of `jobs` and the per-device settings keeps a mirror for one release, as ADR 0022 does for the AI keys.
- Two-device tests become part of the release check for changes that touch writes.
- The secret storage question (per vault or app wide on mobile) stays open; the confirmation of "Remove" for an AI already warns that other vaults may lose the key (#572).

## Open points for the owner

1. **Supported ways:** Obsidian Sync and Relay as proposed, or only one of them?
2. **Your own devices:** try Obsidian Sync instead of Git for PC and phone (it removes the conflicts you see now), or stay with Git until the plugin hardening (plan step 1) is done?
3. **What is shared with others:** only the recipes (with pictures), or also the shopping list, the meal plan, the attempts and ratings? Receipts and loyalty cards stay private (proposed).
4. **Which phone** (Android or iPhone) and which people's devices should the two-device tests cover?
5. **Release:** plan step 1 in 1.4.0 or 1.5.0?

## Sources (read 12.12.2026)

Obsidian Sync: [notes and conflicts](https://obsidian.md/help/sync-notes), [settings](https://obsidian.md/help/sync/settings), [plans](https://obsidian.md/help/sync/plans), [collaborate](https://obsidian.md/help/sync/collaborate), [troubleshoot](https://obsidian.md/help/sync/troubleshoot). Relay: [docs](https://docs.relay.md/), [shared folders](https://docs.relay.md/guides/private-shared-folders/), [with other sync services](https://docs.relay.md/guides/using-relay-with-other-sync-services/), [what Relay can see](https://docs.relay.md/how-relay-works/what-relay-can-see/), [repository](https://github.com/No-Instructions/Relay). Obsidian Git: [repository](https://github.com/Vinzent03/obsidian-git), [docs](https://publish.obsidian.md/git-doc). LiveSync: [repository](https://github.com/vrtmrz/obsidian-livesync). Syncthing: [syncing](https://docs.syncthing.net/users/syncing.html), [Android app discontinued](https://forum.syncthing.net/t/discontinuing-syncthing-android/23002). Remotely Save: [repository](https://github.com/remotely-save/remotely-save). Plugin API: [onExternalSettingsChange](https://docs.obsidian.md/Reference/TypeScript+API/Plugin/onExternalSettingsChange), [forum report](https://forum.obsidian.md/t/bug-onexternalsettingschange-not-firing/99672), [secret storage](https://docs.obsidian.md/plugins/guides/secret-storage), [forum report on mobile](https://forum.obsidian.md/t/secretstorage-appears-to-be-shared-across-vaults-on-mobile-but-vault-scoped-on-desktop/117793).
