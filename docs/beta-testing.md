# Beta testing

Better Cooking is in the Obsidian Community Directory. You install the public version in Obsidian under Settings → Community plugins → Browse, and Obsidian keeps it up to date. You do not need anything on this page for that.

This page is for testers who want upcoming versions before they are public. Those versions are betas (version numbers like `1.1.0-beta.1`). Testers install them with [BRAT](https://github.com/TfTHacker/obsidian42-brat) (Beta Reviewers Auto-update Tester), which installs the newest release or pre-release of the repository and keeps it up to date. BRAT can also stay on one version (freeze). No account or token is needed. A beta can be unfinished and can require a newer Obsidian version than the public one (BRAT or Obsidian tells you when it does); keep a backup of your vault if the recipes matter to you.

## Install a beta

1. In Obsidian: Settings → Community plugins → Browse, install and enable **BRAT**.
2. Settings → BRAT: turn on the option to update beta plugins when Obsidian starts.
3. Command palette: **BRAT: Add a beta plugin for testing**, enter `JakobBolenbach/better-cooking`, confirm.
4. Settings → Community plugins: enable **Better Cooking**. Obsidian 1.11.4 or later is required.

If Better Cooking is already installed from the Community plugins list, BRAT replaces it with the beta. Obsidian does not update a beta (`1.1.0-beta.n`) to the public `1.1.0` by itself; BRAT does, or you remove the plugin from the beta list and update it under Community plugins.

On a phone or tablet repeat the steps there.

<details>
<summary>Only if the repository is private (invited testers)</summary>

BRAT then needs a GitHub token to read the repository:

1. Accept the invitation to `JakobBolenbach/better-cooking` on GitHub.
2. On GitHub: Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token. Repository access: only `JakobBolenbach/better-cooking` (or "All repositories" if it is not offered). Permissions: Contents, read-only, nothing else. Expiration: end of the beta.
3. Settings → BRAT: enter the token in the field for a GitHub personal access token, then continue with step 3 above. The same token works on every device; delete it on GitHub when you leave the beta.

</details>

## First steps

- Settings → Better Cooking: choose the recipe folder (default `Recipes`). An empty folder is fine.
- Open the chef's hat in the left sidebar, then **Fetch recipe**: paste the link of a recipe website. Sites with schema.org recipe data (most large recipe sites) are imported without AI or account.
- Recipe notes you write yourself follow [docs/recipe-format.md](recipe-format.md).

## What to look at

- Overview, search, recipe page with servings, cooking mode with timers, on desktop and on the phone.
- Import of recipe websites you actually use: what worked, what was missing.
- Anything confusing, slow or broken.

## Feedback

Open an issue with the bug or feature template. Leave out private data (tokens, personal paths, other people's recipes). For a security problem use a private security advisory instead (see [SECURITY.md](../SECURITY.md)).

## Leaving the beta

BRAT: remove Better Cooking from the beta list. To keep using the plugin, install the public version under Community plugins (reinstall it there if it was removed); to stop, uninstall it. Your recipe notes stay in your vault.
