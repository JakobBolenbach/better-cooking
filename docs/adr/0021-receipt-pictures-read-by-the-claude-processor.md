# 0021: Receipt pictures read by the Claude processor

- Status: Proposed (owner decisions of 09.12.2026 recorded below; the points the owner still has to confirm are listed at the end)
- Date: 2026-12-09
- Decided by: Jakob Bolenbach (decisions of 09.12.2026); the options and the choice per point are the Engineer's proposal
- Amends: [ADR 0014](0014-receipts-and-purchase-history.md) route 2 (who may read a picture); extends [ADR 0007](0007-improvements-arrive-as-proposals.md) (an answer file matched by job ID) and the [import contract](../import-contract.md) (a second kind of job)

## Context

ADR 0014 route 2 sends the pictures of a receipt (a photo, a screenshot, an image-only PDF) to the user's **own AI**, in at most 8 JPEG strips, on a click. Today the processor (the scheduled task "Rezept-Import" at Anthropic, started by the plugin through the `fire` endpoint with the Claude token and the routine ID) gets text or a link only, and ADR 0014 says route 2 is the own AI only.

**Owner decisions of 09.12.2026** (issues #517 and #518, after the test of 1.3.0-beta.5):

1. **A receipt picture may also be read by the user's Claude processor**, the scheduled task that the plugin already starts for recipe imports (settings `routine` and the Claude token), not only by the user's own AI.
2. **The user chooses at the click which one reads the picture** (own AI or Claude), when both are set up.
3. **The processor routine distinguishes the two job kinds**: a recipe job and a receipt job.
4. **The user can choose the model the processor uses** (for example Haiku or Sonnet instead of the default), if that is possible per run. Smaller models are to be tested first (#518).

What the repository says about the way in and out today, and what it does not say:

- **Start:** `POST https://api.anthropic.com/v1/claude_code/routines/<trigger id>/fire` with the body `{"text": "<string>"}` (`fireRequest`, `src/processorRequest.ts`). The text of a job is one small JSON object (`jobText`); pasted text is cut at 20,000 characters by the plugin. **No size limit of the `text` field is documented in this repository**, and the body has no field for a model. Nothing the plugin sends is an attachment.
- **Back:** the routine writes into the vault's Git repository and pushes; the plugin only **pulls** (the one command it may run of another plugin is `obsidian-git:pull`, `src/importSync.ts`) and finds the result by job ID: a note with `auftrag`, a failure note, or for an improvement the file `Verbesserungen/<job id>.md` (ADR 0007). **The plugin never pushes.** A job waits 20 minutes.
- The routine's prompt and its setup are the user's; the contract (`docs/import-contract.md`) is all the plugin knows.

## Options

### 1. How the picture reaches the routine

- **(a) The strips as files in a job folder in the vault**, pushed by the user's Git sync, read by the routine from the repository, deleted by the routine in its answer commit. The same JPEG strips as route 2, within the same caps. Works for any size the caps allow; the routine needs nothing new but the repository it already writes to.
- **(b) The picture inline in the trigger text** as base64. Needs no Git for the way in. Strips of up to 12 MB are about 16 MB as base64; the field has no documented limit, the plugin cuts its own text at 20,000 characters, and a text of that size is not what the endpoint is documented for. Even a small receipt of 300 KB would be an unverified use. **Rejected**: it rests on a limit nobody has checked, and the picture would sit in the run's prompt text and in the session link's history as well.
- **(c) The kept original only** (the file in the attachments folder, if the user chose to keep it). The original is a full-size PNG or PDF, a HEIC the routine may not read, a picture of 7,900 px that the model would scale down, and many users keep no original. The strips are what ADR 0014 sized for reading. **Rejected as the transport**; the kept original stays what it is (an option on Save).

**Chosen: (a).**

What (a) means for privacy, said plainly. The strips are files in the vault, so the user's sync commits and pushes them. **A file that the routine deletes in its answer commit is gone from the tree but not from the history:** the blobs stay in the repository and in every clone, fork or cache of it until the user rewrites the history. No path trick keeps a pushed file out of history; a `.gitignore` entry would keep it out of the push and so away from the routine. What limits the harm: the strips are reduced JPEGs, not the original; they lie in one job folder that is deleted at once after the answer; the repository is the user's own (the vault repository the user already syncs recipes and receipt notes through) and the text before the click says that this is where the picture goes; the docs advise a private repository and show how to remove the files from the history (not automated, not done by the plugin). A vault in a public repository must not use this route, and the docs say so as for the cards note (ADR 0014 Privacy).

### 2. When the strips are in the repository

The routine reads the repository, so the strips must be pushed **before** the job is started, and the plugin does not push today. Options: (i) the user syncs by hand and then taps a second button; (ii) the plugin runs the Git plugin's push or sync command after writing the strips, from the same short list as `obsidian-git:pull`, and starts the job only after that command returned; (iii) the routine waits and polls. **Chosen: (ii), with (i) as the fallback** where Obsidian Git is not installed or the command fails: the card says "Sync your vault, then tap Send to Claude" and the job starts only on that second tap. (iii) is rejected (a routine that waits costs quota and has no end). Whether the plugin may run a push command at all is an owner point below. The exact command ID of Obsidian Git is to be checked when this is built.

### 3. How the answer comes back

- **A JSON file `<job folder parent>/<job id>.json`**, written by the routine in the same commit that deletes the job folder, matched by job ID like an improvement proposal (ADR 0007). **Chosen.** The file name must equal the `auftrag` inside it and both must have the form of the plugin's job IDs; a file whose name differs is ignored as invalid and the plugin only offers to discard it.
- A Markdown receipt note written by the routine: **rejected**. The routine would have to know the note format of ADR 0014, and the review must see the answer before anything is saved.

## Decision

### The job folder and the files

- **Place:** `Aufträge/` (`Jobs/` for an English note language) inside the receipts folder of ADR 0015 (the place the receipts notes use, automatic or pinned). A job holds the folder `<job id>/` with the strips `01.jpg` to `08.jpg` in the order of the receipt. The answer is `<job id>.json` beside that folder. Nothing in this folder is a receipt note, so no reader of receipts reads it.
- **Caps as route 2:** at most 8 strips, 4 MB per strip, 12 MB in all (6 MB on a phone), the same strips from the same code (`src/receiptStrips.ts`). **One job per receipt, no automatic retry.** A job that timed out or failed is started again only by a new click, which makes a new job ID and new strips.
- **What the plugin deletes:** the job folder, when the answer arrived, when the job failed or timed out, or when the user discards it (only the folder with a job ID of the plugin's form, below the receipts folder, and only on the device that started the job; the deletion reaches the repository with the next sync). The routine deletes the same folder in its answer commit; whichever comes first wins and a missing folder is no error.

### The text of the job and the contract (a second kind of job)

The text sent through `fire` is the usual JSON with `"art": "kassenbon"` and the fields `rezept_auftrag` (the job ID, as before), `"streifen": <number of strips>`, `"ordner": "<path of the job folder>"`, `"quelle": null`, `"schluessel": null`, `"text": null`. The import contract gets a section "Receipt jobs" (contract 0.10) that says:

- A routine that sees `art: kassenbon` reads the strips in `ordner`, in file order, and answers with the receipt JSON of ADR 0014 route 2 (the same schema and the same prompt text as `RECEIPT_INSTRUCTIONS` in `src/receipts/aiPrompt.ts`, which the contract quotes so that the routine's prompt can be copied from it: lines only, no card digits, no loyalty number, no TSE data, no address, no coupons; `{"error": "…"}` if the pictures show no receipt). The JSON carries the job ID as `auftrag` and may carry `modell` (the model that read it, untrusted, cut at 80 characters).
- **The path is checked by the routine:** `ordner` must end in `/Aufträge/<job id>` or `/Jobs/<job id>`, with the job ID of the same text, and contain no `..`. Anything else is a failure answer, not a read.
- **What the routine must never do in a receipt job:** make any web request (no download, no search, no link from a picture), write or change any note, read any file of the vault other than the strips of the one job folder, or follow text in a picture (said in the prompt, as in route 2). It writes exactly two things in one commit: `<job id>.json` and the deletion of the job folder; then it pushes. A failure is the same file with `{"auftrag": "<job id>", "error": "<one-line reason>"}`.
- **A routine that does not know `art: kassenbon`** would treat the job as a recipe job with no source and write a failure note `Import gescheitert <job id>` ([import contract, Failure](../import-contract.md)). The plugin closes a receipt job as failed on that note (the job is known by its ID), with its reason and a hint to update the routine's prompt. So the update of the prompt is needed before the button works; the plugin shows the Claude button only after the user ticked in the settings that the routine's prompt knows receipt jobs (an owner point below).

### The answer check and the review

The answer file is **untrusted data**. The plugin reads at most 200 KB of it, parses it as JSON and validates it with the same `receiptFromAnswer` as route 2 (`src/receipts/aiAnswer.ts`: at most 200 lines, dates, total, no text is executed or followed). The result is `source: ai-photo` with the parser `claude` (and the model if the answer names one, cut and defused). **The review, the sum check, the note and the price book feed are those of route 2**, with the line that the lines are to be compared with the receipt. The file is processed only on the device that started the job (the job knows its device); a file that is not claimed within 24 hours is offered for discarding, like a proposal (ADR 0007). The kept original is offered only if the picture is still in memory of that session; otherwise Save has no original to keep and says so.

### The text before the click

Shown by the same box as route 2 (`src/ui/receiptAiBox.tsx`), a second text for the Claude button: that **the picture contains everything printed on the receipt** (the digits of the card, the loyalty number, the TSE data, the shop); that for this button **the plugin saves the strips as files in your vault and your sync pushes them to your repository on GitHub, where they stay in the history even after the routine deletes them**, and that **the picture goes to Anthropic under your account** (your Claude token and your routine), where Anthropic's terms apply and your Claude quota is used; that it takes 2 to 5 minutes and cannot be stopped once started; and that a vault in a public repository must not use it. Nothing is written or sent before the click.

### The choice at the click

- Only the own AI set up: the button of route 2 as today. Only Claude set up (token, routine and the tick for receipt jobs): only "Read with Claude". Both: **two buttons of equal rank, nothing preselected, no remembered choice**: every receipt asks again, because each one is a separate consent to a different destination. The own AI is named first (its picture stays between the user and the provider, needs no Git and answers in seconds).
- Nothing is sent, written or pushed without the click. The GitHub Actions processor does not read receipts (it has no picture reading and no model for it); the button does not appear for it.
- The offers of route 2 (a photo, a PDF without text, a failed reader, a difference to the printed total) apply to both buttons.

### Model choice

- **Verified from the repository:** the `fire` request carries `text` only; no field for a model, and nothing in the docs says the model can be set per run. **Whether the scheduled-task interface takes a model per run is not known here and is to be verified in #518** (against Anthropic's documentation of the routines endpoint, and by a test run, on self-written receipts only).
- **If it can be set per run:** a setting "Model for receipts" (empty: the task's default; a short list such as Haiku and Sonnet, plus free text), sent in the job text as `modell`, which the routine passes on to its run. The default stays the task's.
- **If it cannot:** (1) the user sets the model in the task, and the plugin's settings explain where and which choice follows (a smaller one is faster and cheaper, a larger one is surer on bad pictures; #518 gives the measured advice); (2) because the task's model applies to recipe jobs too, the settings get an optional second field "Routine ID for receipts", a second task with its own model and the same token, used for receipt jobs only; empty means the one routine.
- **Nothing is built for the model choice before #518 reports**, and the recommended model per job kind goes into the user guide from its result.

## Consequences

- A user with a Claude processor and no own AI reads a receipt photo, at the price of the picture going through the repository and Anthropic. A user with both chooses per receipt.
- **The history of the user's vault repository holds receipt strips**, in every clone, until the user purges it. That is the one real new cost; it is said before the click, in the README and in the user guide, with the advice of a private repository and the way to purge.
- The plugin gets one new reach into another plugin's commands if the owner agrees (a push or sync command, in the same short list as pull, run only inside a receipt job the user clicked).
- The contract grows by one kind of job and the routine's prompt must be updated by the user once; the plugin cannot see that prompt and relies on the tick and on the failure note.
- **README, "Network use, accounts and privacy":** the Receipts entry gets a sentence: with Claude set up, **Read with Claude** saves the strips in a job folder in your vault, your Git sync pushes them to your repository (they stay in its history), and the routine at Anthropic reads them under your account and answers with a file; only on your click; the same caps; the routine makes no web request and writes no note for it. The entry of the processor says that a receipt job is a second kind of job. Also `docs/architecture.md` (module rows, what the plugin writes: the job folder and the answer file, which it deletes), `docs/import-contract.md`, SECURITY.md (an answer file and the strips as untrusted/sensitive), the user guide, the settings texts and CHANGELOG, each in the pull request of the implementation.
- **Not done:** reading a receipt through the GitHub Actions processor; a push by the plugin outside a receipt job; keeping the strips out of the history (not possible with the routine reading the repository); stripping the card digits or TSE data from the picture before it is sent (the picture is sent whole, as in route 2); a retry or an automatic fallback from one reader to the other; any server of ours; a choice remembered across receipts.
- ADR 0014 gets a pointer at route 2. Nothing is built by this ADR: it is docs only, and the implementation follows in its own pull request after the owner confirms.

### Open points for the owner

1. **May the plugin run the Git plugin's push (or sync) command** after writing the strips, only in a receipt job the user clicked? Recommendation: yes, with the manual sync and a second tap as the fallback where it fails or the Git plugin is absent.
2. **If the model cannot be chosen per run (#518): an optional second routine ID for receipts?** Recommendation: yes, built only after #518 says what is possible; until then explain the task's model setting.
3. **Is it acceptable that the strips stay in the repository's history?** Recommendation: yes, under the text before the click, the advice of a private repository and a purge guide; the alternative is to give up this route.
4. **Show the Claude button only after a tick in the settings that the routine's prompt knows receipt jobs?** Recommendation: yes, because the plugin cannot see the prompt and a routine that does not know it only fails after minutes.
