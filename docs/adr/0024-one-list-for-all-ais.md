# 0024: One list for all AIs, processors included

- Status: Proposed
- Date: 2026-12-12
- Decided by: open (owner). The direction is the owner's (feedback of 12.12.2026 on 1.4.0-beta.1, issue #579); the options, the model and the plan are the Engineer's proposal
- Amends, if accepted: [ADR 0022](0022-several-own-ais.md) (an entry of My AIs gets a kind), [ADR 0005](0005-imports-without-an-ai-vendor.md) (the processor setting), [ADR 0007](0007-improvements-arrive-as-proposals.md) (who may improve a recipe); takes up the open draft ADR 0021 (receipt pictures read by the Claude processor, pull request #525)

## Context

Since 1.4.0-beta.1 the user can set up several own AIs (ADR 0022) and chooses one at each AI action. Two other ways for an AI to read a recipe stay outside that list:

- **The Claude processor:** the user's scheduled task at Anthropic, started through the `fire` endpoint with the Claude token and the routine ID; it writes its answer into the vault's Git repository ([import contract](../import-contract.md)).
- **The GitHub processor:** the workflow "Rezept importieren" in the user's repository, started with a GitHub token.

They are set up in their own section at the bottom of the settings (token, routine ID, repository), chosen through the setting "Processor" (`auto`, `none`, `claude`, `github`, `ai`; `auto` = Claude if set up, else GitHub, else the own AI), and offered in the recipe menu as "Improve with Claude" / "Improve with GitHub".

**Owner feedback of 12.12.2026:** the list "My AIs" is clear, but the section below it with the Claude token, the routine ID and the GitHub token is a special case. Claude should simply be one more entry of the list, with a different setup to go through; nothing should be a special case. "Improve with Claude" puts a strong bias on Claude; better is a general "read again with another AI", where any entry that can do it may be chosen: an own AI, the Claude routine or a workflow.

## Options

1. **Leave the processors where they are**, rename "Improve with Claude" to a neutral "Read again" with a picker of own AIs and processors. Small, but the settings keep two worlds and two ways to choose (the processor setting and the pickers).
2. **One list with kinds of entries** (proposed): every way to an AI is an entry of My AIs. An entry has a **kind** that decides its setup and what it can do. The pickers of ADR 0022 list the entries that can do the action. The processor setting goes away; its job is done by the default and the picker.
3. **Processors as entries, but a separate default for imports**: as 2, with a second star "default for imports". More flexible, more to explain; not needed while the picker remembers the choice per kind of action (ADR 0022).

## Decision (proposed: option 2)

### Kinds of entries

| Kind                | Setup (guided, in the list)                                      | Secrets (per device)            | Answers                           |
| ------------------- | ---------------------------------------------------------------- | ------------------------------- | --------------------------------- |
| **API** (today's)   | provider, address, model, key, picture mode                      | the key of the entry (ADR 0022) | at once, in the plugin            |
| **Claude routine**  | Claude token, routine ID, the routine's prompt from the contract | Claude token                    | after 2 to 5 minutes, through Git |
| **GitHub workflow** | GitHub token, repository, the workflow from the contract         | GitHub token                    | after minutes, through Git        |

Claude through the API is an entry of kind API (as decided on 09.12.2026). Each kind has its own guided setup started from "Add an AI" ("What do you want to add?"), and the same row in the list: name, kind and model or repository, the state of its secret, star, duplicate, remove.

### What an entry can do

| Action                                               | API                   | Claude routine                            | GitHub workflow                |
| ---------------------------------------------------- | --------------------- | ----------------------------------------- | ------------------------------ |
| Import of pasted text, a page without recipe data    | yes                   | yes                                       | yes                            |
| Social media post, recipe only in a video (ADR 0011) | text of the post only | yes (watches the video)                   | yes, as far as its adapter can |
| Read again, feedback (ADR 0007)                      | yes (at once)         | yes (as a proposal, through Git)          | yes (as a proposal)            |
| Translate, What can I cook?, ideas                   | yes                   | no (minutes and quota for a short answer) | no                             |
| Receipt picture (ADR 0014 route 2)                   | if it reads pictures  | only with ADR 0021 (job folder, push)     | no                             |

The pickers of ADR 0022 show only the entries that can do the action; an entry that answers through Git says so beside the picker ("answers in a few minutes through your Git sync"). "Without AI" stays a choice of the import (today's processor `none`), as the first item of its picker, not as an entry.

### "Read again" instead of "Improve with Claude"

The recipe menu gets **one** item "Read again" (today's "Fetch again" with its options) with the picker of the entries that can read again. An API entry reads at once and shows the review of "Fetch again"; a routine or workflow sends an improvement job and its answer arrives as a proposal (ADR 0007), as "Improve with …" does today. Feedback ("Something wrong? Fetch again with a hint") uses the same picker. No entry is named in the menu itself.

### Data model and older devices

- `aiProfiles` (ADR 0022) gets a field `kind`: `api` (missing = `api`, so today's data reads unchanged), `claudeRoutine`, `githubWorkflow`. A routine entry keeps its routine ID, a workflow entry its repository; the tokens stay in their slots (`rezepte-claude-token`, `rezepte-github-token`). **At most one entry of each processor kind** in this step: the secret slots and the contract know one routine and one repository, and nobody asked for two.
- **Migration:** a set-up Claude processor becomes an entry "Claude (routine)", a GitHub processor an entry "GitHub workflow". `processor: auto` becomes the order of today (the default stays the user's default AI; the import picker preselects the routine if one is set up, as `auto` did); `none`, `claude`, `github`, `ai` become the remembered choice of the import. The flat keys `processor`, `routine`, `repo` stay written as a mirror for older devices, as `main` is mirrored (ADR 0022).
- The limit of entries (ADR 0022: 5) counts the processors as well, or is raised; owner point below.

### Privacy and network

No new request. The routine and the workflow are started only by the user's click, as today, and only the one chosen entry gets the data. What the text before a click names stays per entry (provider and model, or "your scheduled task at Anthropic", or "your repository on GitHub").

## Consequences

- The settings have one place for every AI; the section "Processor" and its fields go away; the setup guide asks "What do you want to add?".
- "Auto" disappears as a word; the user sees the default and the remembered choice instead.
- The import, the recipe menu, the feedback and the receipt box use one picker each; `tests/aiActions.test.ts` grows by the processor kinds.
- Draft ADR 0021 becomes the capability "receipt picture" of the routine kind; its open owner points (push command, the tick for the routine's prompt, the model per run) stay open there.
- Large change: settings, setup guide, migration, import flow, recipe menu, docs. Planned in small pull requests like ADR 0022.

## Plan (small pull requests, each passes `pnpm check`)

1. Data model: `kind`, migration of the processor setup, mirror for older devices; no visible change.
2. Settings: the list shows processor entries; "Add an AI" asks for the kind; the old section goes away.
3. Import: one picker with "Without AI", API entries and processors; the setting "Processor" goes away.
4. Recipe menu and feedback: "Read again" with the picker; "Improve with …" goes away.
5. Docs: user guide, architecture, import contract (nothing in the contract changes but the names).

## Open points for the owner

1. **Option 2 as proposed?** Or option 1 (only the menu item becomes neutral) for now.
2. **Limit:** do processors count towards the 5 entries, or is the limit raised (for example to 8)? The 5 of ADR 0022 is an Engineer's choice: every entry is a key in the secret storage and a line in each picker; a constant that can change.
3. **Translate and What can I cook? through the routine:** proposed no (minutes and quota for a short answer). Agreed?
4. **Name of the list:** "My AIs" for all, or "AIs and processors"?
5. **Release:** 1.4.0 (with a beta round of its own) or 1.5.0, after 1.4.0 is out with what it has?
