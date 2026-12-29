# 0011: The AI watches the video

- Status: Accepted
- Date: 2026-12-01 (proposed 2026-11-30)
- Decided by: Jakob Bolenbach

## Context

Many recipes from Instagram reels, TikTok and YouTube Shorts show the preparation only in the video: the caption has the ingredients and at most "preheat the oven", there are no subtitles, often only music. Today every import path reads text only. The caption is read by the plugin itself ([ADR 0005](0005-imports-without-an-ai-vendor.md)) or by the processor, and the own AI gets text. A test on 30.11.2026 (a Lahmacun reel) gave two oven steps from Gemini. "Improve with Claude" gave six steps, four of them marked "(Annahme)" (assumption), because Claude does not see the video either. Issue #222 asks for an AI that really watches the video. Recipes shown only in a video should be as complete as recipes from a website, with steps that are facts from the video and assumptions that stay marked. Several ways may exist side by side, the planned app (#16) should be able to reuse them, and the result may improve over time.

Research on 30.11.2026 (sources in issue #222):

- **Getting the video.**
  - Instagram: the public page and the embed page no longer carry a video address without login. The routes scrapers use (Instagram's internal queries) get around access control and break every few weeks.
  - TikTok: the page names the file, but the download needs the page's cookies.
  - YouTube: no download is possible without solving its signature challenges.
  - Apify, which the processor already uses, returns the Instagram reel's `videoUrl` (signed, short-lived) and can store TikTok videos.
- **AIs that take video.**
  - Google Gemini, through its own API (not the OpenAI-compatible address the preset uses), takes:
    - an MP4 up to 100 MB in the request;
    - larger files through an upload;
    - a public YouTube link directly (preview, free up to 8 hours of video per day).
  - Gemini costs about 300 tokens per second of video: a 60 s reel is about 18k tokens, free on the free tier or about half a cent paid with Flash-Lite. Google uses free-tier data to improve its products.
  - OpenRouter takes video for about 100 models, Gemini among them, as a `video_url` part on the existing OpenAI-compatible path.
  - OpenAI, Anthropic, Mistral, Groq and local models take images (frames) and, separately, audio for transcription, but no video.
- **Frames in the plugin.** `<video>` and `<canvas>` can take frames from a downloaded file, and Web Audio can decode the sound. This is standard web code that would also work in the app. It is untested on iOS. On mobile, Obsidian's `requestUrl` is reported to crash from about 20 to 50 MB. _(Amendment 09.12.2026, ADR 0014 route 2: pictures of a receipt go to the same kind of provider interfaces as strips of at most 4 MB and, on a phone, 6 MB in all, far below that size; the phone test #392 in 1.3.0-beta.5 checks it.)_
- **The processor's machine.** The Claude routine runs on a cloud machine (Ubuntu, 4 CPUs, 16 GB). It can install ffmpeg, already reaches `*.googleapis.com`, can hold a Gemini key as a hidden network secret, and Claude can look at the frames itself. The GitHub runner can install ffmpeg too.

## Decision

The AI watches the video where it can do so reliably and within ADR 0005. Each way stays optional and is said plainly in the README.

1. **Processor first (stage 1).** For a video post whose caption has no real preparation (#220 decides that), the processor downloads the video it gets from Apify right away and lets an AI watch it:
   - with a Gemini key as a secret: the whole video goes to Gemini (the default "eye"), for YouTube as the link;
   - otherwise Claude gets frames spread evenly over the video (about one per second, at most 30) plus the platform's own subtitles if the platform provides them. There is no speech recognition. Music-only reels therefore stay mostly assumed;
   - YouTube without a Gemini key: only the caption or description is read, the steps stay assumptions (no frames, no download, ADR 0005).

   This changes only the routine and the workflow, not the plugin's network use. The README line on the processor says that it may download the post's video and send it to the AI set up there.

   **Requirement of stage 1: the setup is explained inside the plugin.** Two places: the processor step of the setup and settings view, and the social-link import dialog when a processor is configured (a short line plus the link "How video reading works" to the full explanation). Stage 1 is not done unless the explanation, in English and German, states all of:
   - what the routine does (downloads the video, an AI watches it, the result comes back as a proposal);
   - what is needed: the routine, Apify, the allowed domains, and optionally the Gemini key as a network secret;
   - costs per reel (Apify, Gemini or the Claude quota);
   - the data flow: video to Apify and to Google or Anthropic, faces and voices included, free-tier use by Google;
   - what happens without each part;
   - where the result shows up (as a proposal on the recipe page);
   - how to confirm assumptions.

   The user guide holds the same steps in more detail.

2. **Evidence per step, in the note.** Every step says where it comes from. A step seen or heard in the video ends with `(Video m:ss)` in both languages. A step that is not from the source ends with `(Annahme: <why>)` in a German note and `(Assumption: <why>)` in an English one; the reader also accepts the legacy `(Annahme)` without a colon. The AI returns the evidence as data and plain, tested code checks it:
   - a timestamp must lie within the video;
   - a "seen" step without a timestamp becomes an assumption.

   Where this runs: in stage 1 the check runs in the routine, because only the routine knows the video's duration. There is one source: the pure evidence-check module lives in the plugin repository, with its tests and fixtures. A build script emits a standalone copy (with a version note) that the routine's skill ships. The plugin checks marker syntax only and treats everything a processor writes as untrusted. In the plugin's own stages the same module runs in the plugin.

   The markers are part of the step text, so the fingerprint ([ADR 0006](0006-hand-edits-and-the-import-fingerprint.md)) covers them like any text. The video is never stored in the vault. Frames may be kept later as step images (#172).

   **The assumption part of the state.** Existing state logic and stored reasons stay as they are (processor reasons, "too long, cut", fetch-again reasons). Only the assumption part belongs to the plugin. One pure function, `assumptionState` (working name), finds the assumed steps by the markers and builds "n of m steps assumed" from its own fixed, localized sentence. The rule:
   - assumptions present and no valid confirmation: the state is at least `teilweise` and the plugin's sentence is in `import_fehler`;
   - valid confirmation: the plugin removes exactly its own sentence (a template match on text it generated), and the state becomes `fertig` only if no other reason remains.

   The state `offen` (job running) is never touched by the assumption part. The template match recognises the sentence in both languages. Processors do not write the assumption reason; the plugin adds it ([import-contract.md](../import-contract.md) says so). The recipe page derives the assumption part only for display and for the button, and never overwrites the stored state of other notes.

   **Confirming the assumptions.** The recipe page shows a button "Assumptions are right" when assumptions are present and not confirmed. If other reasons remain, the button still confirms the assumptions, the state stays `teilweise` for the other reasons, and the page says so. One click writes, in one compare-and-set that compares the steps hash and requires that no improvement is busy (Undo is offered like for other writes):
   - the frontmatter field `annahmen_bestaetigt` in a German note, `assumptions_confirmed` in an English one (an own name is possible; the same value format in both). Its value is the steps hash of the current text in the format of ADR 0006: `"v1;steps:0p7a"`;
   - `import` and `import_fehler` as the rule above gives them, written as `refetch.ts` writes them (an emptied `import_fehler` stays as an empty value).

   **Read rule.** A confirmation is valid if and only if `readStored(field).hashes.steps` equals the steps hash of the current text (`fingerprints(text).steps`) or equals the `steps` entry of `import_hash`.
   - Confirm without earlier edits: both are equal. Later hand edits keep it valid through `import_hash`. A merge that replaces the steps changes `import_hash.steps`, so the confirmation is permanently invalid and the user confirms again.
   - If the user hand-edited the steps before confirming, the field stores the current text's hash, and a further edit then needs a new confirm. That is acceptable.
   - An unknown version (`v2;…`) is invalid and never overwritten, as in ADR 0006.
   - A stale field is harmless and is never cleaned up.

- Amendment (29.12.2026, #733): the button "Assumptions are right" is now **That's right** (German **Stimmt so**), joined by **Show**, and the page says "The import added n of m steps". Added steps alone are shown calmly, without a warning, on the recipe page and on the recipe card; the state written to the note stays `teilweise` and the stored sentence keeps its form.
- Amendment (review of the pure modules, PR #255): a processor-written confirmation is discarded on arrival. When a note or a proposal from a processor arrives, the plugin drops `annahmen_bestaetigt` / `assumptions_confirmed` and `import_hash`; it trusts these two fields only if it wrote them itself.
- Limitation: for a processor note without `import_hash` (the confirm write does not write one), an edit of the steps in a plain editor invalidates the confirmation and the user confirms again.
- Contract: `teilweise` from a processor always carries a reason. A `teilweise` without text (an old note) is never lifted by a confirmation; only the plugin's own sentence is removed, and the state becomes `fertig` only if that sentence was there and no other reason remains.
- Product decision: the plugin's sentence stays in the plural form ("1 von 1 Schritten angenommen."), pinned in `tests/fingerprintFormat.test.ts`.
- The frontmatter readers must agree where the frontmatter ends (`readersAgree`); if they do not, a confirmation is invalid and `dropForeignConfirmation` serves both readers.
- The field joins the migration and pin obligations of ADR 0006 (`tests/fingerprintFormat.test.ts`).

Merge (`planRefetch`), `closeUnimproved`, `recipeNote` (every note the plugin builds: a proposal saved as a recipe, a translation, an own-AI import, a saved idea), the recipe editor's save write, the arrival of an announced processor note and the recipe page all use `assumptionState`, so validity never depends on every writer keeping the field in sync.

The markers stay in the step text as the honest record. Confirmed does not mean seen: the marker still says `(Annahme: …)`, and the page shows a quiet "confirmed" note instead of the warning. Processors never write or copy the field. A field a processor wrote is dropped on arrival (amendment above); a copied field in any other note counts only if it matches these hashes. A translation and "proposal saved as a recipe" do not carry the field.

**This amends [ADR 0007](0007-improvements-arrive-as-proposals.md), narrowly.** The state of a note after applying a proposal or closing a job is the proposal's state plus or minus the assumption part; everything else is taken as before.

3. **Own AI in the plugin (stage 2), without downloading from platforms.** The order is fixed:
   - (a) **YouTube link to Gemini:** a second request path to Gemini's own API with the same key. Only the link goes to Google. The smallest step, no file handling, works on phones.
   - (b) **A video file from the user:** saved from the app and chosen or shared into the import. It goes to Gemini, or to OpenRouter as a video part. Limit: the request at most 20 MB including base64 overhead (the file about 15 MB); the final value comes from the iPhone device test.
   - (c) **TikTok's own subtitles** from the page the plugin already loads, as extra text for any AI.
   - Each AI preset says whether it takes video, only frames, or neither, and the import offers only what works. Sending a video is opt-in, with a note that it shows faces and voices and how the provider uses the data.
4. **Frames and sound in the plugin (stage 3)** for AIs without video, only after the device test on iPhone and Android.
5. **Not done.** The plugin itself does not download videos from Instagram, TikTok or YouTube and sends no cookies or tokens of a platform. That would cross ADR 0005 and break all the time. A later change would need a new decision.

## Consequences

- With the processor, recipes shown only in a video become usable without anything new in the plugin. The improvement arrives as a proposal like today ([ADR 0007](0007-improvements-arrive-as-proposals.md)), with markers that show what was seen and what was guessed.
- The video goes to Apify and to the AI the user set up (Gemini or Claude). Both must be named in the README and in the processor's own docs.
  - On the Gemini free tier, Google may use the data to improve its products.
  - The cloud environment needs the CDN addresses of Instagram and TikTok on its list of allowed domains, plus the optional Gemini key as a network secret. The user sets both up once (guide in the user guide).
- The evidence check, the markers and the request builders are pure functions with tests. The app (#16) can use them unchanged. Only the download and the request go through `requestUrl`.
- The setup is a real hurdle: processor routine, Apify, allowed domains, Gemini key. Stage 1 therefore ships with the in-plugin explanation above. For the later app (#16) this complexity has to be taken away from normal users; that is decided anew when the app is designed, and nothing here prepares it beyond keeping the logic in pure functions.
- Docs still to update in the implementation pull request: `docs/architecture.md` ("What the plugin writes"), `docs/recipe-format.md`.
- Stage 2 adds a request path (Gemini's own API: `…/v1beta/models/{model}:generateContent`) and a new kind of import (video file). Both are listed in the README before they ship.
- Music-only reels with fast cuts will still leave some steps assumed. That is honest, and the markers say so.
- Risks:
  - Apify can stop delivering `videoUrl`.
  - Gemini's timestamps on fast cuts are untested.
  - Large files on mobile.
  - Free-tier limits that only AI Studio shows.

Amendment (review of #260, part B), Engineer decisions, confirmed by the owner 06.12.2026:

- **Undo restores the exact text.** Undo of a merge, an edit or a confirmation gives back the note as it was before, byte for byte, and does not apply the assumption part again; only closing a first version that said `offen` goes through the rule.
- **Confirming is bound to what the user saw.** The recipe page passes the steps hash it displayed; the write happens only if the current steps hash to it, otherwise nothing is written and the page says that the steps changed. A confirmation field of another version (`v2;…`) is never overwritten; the write refuses with its own message.
- **Only imported notes** (with an import state) show the line and the button. A legacy marker `(Annahme)` in an imported note counts as an assumption, so an older note improved by Claude may show as partial after its next change.
- **Residual risk, no general vault hook in this stage.** A processor note is checked on arrival only when its job is announced on the device that started it (`reconcileJobs`); a note that arrives without an announced job (written by Claude without a plugin job, or on another device) is not checked. A processor that writes a confirmation matching its own steps would then hide the warning, and a forged valid confirmation also keeps later writes from setting `teilweise` for the assumptions until the steps change. The impact is limited to the warning (the recipe itself stays as it is). The routine's evidence check marks the steps but does not guard the confirmation field itself; the contract forbids the field. A note confirmed before its arrival was announced loses its confirmation and is confirmed again.

## Decided

01.12.2026, Jakob Bolenbach (issue #222): build as proposed, processor first, then the own AI in the plugin. Marker format and "one assumed step makes the recipe `teilweise`" accepted. The user can confirm assumptions (design above). The setup must be explained inside the plugin. The default eye and the order of stage 2 were left to the engineering side and are decided above.

Engineer decision 01.12.2026 (review of #255), confirmed by the owner 06.12.2026: the amendments to the read rule above (a processor-written confirmation and `import_hash` are discarded on arrival, the limitation without `import_hash`, the contract for `teilweise`, the plural sentence, `readersAgree`).

## Addendum 28.12.2026: an arriving note is not written (#720)

Decided by: Jakob Bolenbach (issue #720). This replaces "the arrival of an announced processor note" in the list of writers above.

- **Normal case: no write.** A note that arrives from a processor is left as it is. Writing it right after the sync changed a file that the user had not touched.
- **Safety case unchanged.** A note that arrives with `annahmen_bestaetigt` / `assumptions_confirmed` or `import_hash` is cleaned at once, because the plugin trusts these fields only if it wrote them (`dropForeignConfirmation`). As it is written then anyway, the assumption part is applied in the same write.
- **State as shown.** Cards and the recipe page show the stored state and reason with the assumption markers applied by the same rule (`shownImportState`); nothing is stored. This holds for every imported note, so a note with open markers that says `fertig` (an older `(Annahme)` too) shows as partial before any write, and one whose markers are gone shows as done.
- **The note follows later.** Exactly these writes of an existing note store the matching state (`withAssumptionPart`): the merge of a proposal or of "Fetch again", closing an improvement without one (`closeUnimproved`), every save of the recipe editor that writes (not only one that changes steps), the confirmation, and the safety case above. A note the plugin builds itself (`recipeNote`) has it from the start. The other actions of the recipe page (status, stars, "made it today", attempts, written with `processFrontMatter` for the fields) do **not** apply it.
- **Consequence.** Until then, other readers of the frontmatter (Obsidian's properties, Bases, Dataview) see the processor's state, possibly `fertig` for a recipe with open assumptions.
- **To do in ADR 0025** (open, pull request #584): take this rule up there.
