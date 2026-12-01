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
- **Frames in the plugin.** `<video>` and `<canvas>` can take frames from a downloaded file, and Web Audio can decode the sound. This is standard web code that would also work in the app. It is untested on iOS. On mobile, Obsidian's `requestUrl` is reported to crash from about 20 to 50 MB.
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

   Where this runs: in stage 1 the check is a small tested script shipped with the routine's skill, because only the routine knows the video's duration. The plugin checks marker syntax only and treats everything a processor writes as untrusted data. In the plugin's own stages the same check runs in the plugin as a pure function.

   The markers are part of the step text, so the fingerprint ([ADR 0006](0006-hand-edits-and-the-import-fingerprint.md)) covers them like any text. The video is never stored in the vault. Frames may be kept later as step images (#172).

   **State from content.** One pure function, `stateFromContent` (name for the implementation), derives the import state of a note from its content:
   - gaps as `closeUnimproved` (`src/improve.ts`) finds them today (missing ingredients or steps);
   - plus assumed steps, found by the markers, with the reason "n of m steps assumed";
   - minus the assumptions reason if a valid confirmation exists (below).

   Any other reason still makes the note `teilweise`. The decision is by content, never by the text of `import_fehler`.

   **Confirming the assumptions.** The recipe page shows a button "Assumptions are right" when the derived state is `teilweise` and the assumptions are among the reasons. If other gaps exist too, the button still confirms the assumptions, and the state stays `teilweise` for the other reasons; the page says so. One click writes, in one compare-and-set that compares the steps hash and requires that no improvement is busy (Undo is offered like for other writes):
   - the frontmatter field `annahmen_bestaetigt` in a German note, `assumptions_confirmed` in an English one (an own name is possible; the same value format in both). Its value is the steps hash of the current text, in the format of ADR 0006: `"v1;steps:0p7a"`;
   - `import` and `import_fehler` follow from the derived state, written as `refetch.ts` writes them (an empty `import_fehler` stays as an empty value).

   **Read rule.** A confirmation is valid if and only if the field is present and either its value equals the steps hash of the current text (`fingerprints(text).steps`) or the steps are hand-edited according to `import_hash`. So it does not depend on every writer keeping it in sync: a merge, `closeUnimproved`, Undo and the recipe page all call `stateFromContent`. A stale field is simply invalid and may be cleaned up on the next plugin write. The field joins the migration and pin obligations of ADR 0006 (`tests/fingerprintFormat.test.ts`).

   The markers stay in the step text as the honest record. Confirmed does not mean seen: the marker still says `(Annahme: …)`, and the page shows a quiet "confirmed" note instead of the warning. Processors never write or copy the field ([import-contract.md](../import-contract.md) gets this line). A copied field is harmless: its hash does not match. A translation and "proposal saved as a recipe" do not carry the field.

   **This amends [ADR 0007](0007-improvements-arrive-as-proposals.md).** The state of a note after applying a proposal or closing a job is derived by `stateFromContent`; it is no longer copied blindly from the proposal's `import`.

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
- The implementation pull request updates "What the plugin writes" in `docs/architecture.md` (the field `annahmen_bestaetigt` / `assumptions_confirmed` and the confirm write), `docs/import-contract.md` and `docs/recipe-format.md`.
- Stage 2 adds a request path (Gemini's own API: `…/v1beta/models/{model}:generateContent`) and a new kind of import (video file). Both are listed in the README before they ship.
- Music-only reels with fast cuts will still leave some steps assumed. That is honest, and the markers say so.
- Risks:
  - Apify can stop delivering `videoUrl`.
  - Gemini's timestamps on fast cuts are untested.
  - Large files on mobile.
  - Free-tier limits that only AI Studio shows.

## Decided

01.12.2026, Jakob Bolenbach (issue #222): build as proposed, processor first, then the own AI in the plugin. Marker format and "one assumed step makes the recipe `teilweise`" accepted. The user can confirm assumptions (design above). The setup must be explained inside the plugin. The default eye and the order of stage 2 were left to the engineering side and are decided above.
