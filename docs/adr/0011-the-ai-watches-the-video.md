# 0011: The AI watches the video

- Status: Proposed (draft of 30.11.2026, to be decided by Jakob Bolenbach)
- Date: 2026-11-30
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

## Decision (proposed)

The AI watches the video where it can do so reliably and within ADR 0005. Each way stays optional and is said plainly in the README.

1. **Processor first (phase 1).** For a video post whose caption has no real preparation (#220 decides that), the processor downloads the video it gets from Apify right away and lets an AI watch it:
   - with a Gemini key as a secret: the whole video goes to Gemini;
   - otherwise: frames (about one per second, at most 30) plus a transcript of the audio go to Claude.
   - For YouTube, the link goes to Gemini instead of a download.

   This changes only the routine and the workflow, not the plugin's network use. The README line on the processor says that it may download the post's video and send it to the AI set up there.

2. **Evidence per step, in the note.** Every step says where it comes from. A step seen or heard in the video ends with a marker such as `(Video 0:12)`, and a step that is not from the source keeps `(Annahme: <why>)`. The AI returns the evidence as data, and plain, tested code checks it:
   - a timestamp must lie within the video;
   - a "seen" step without a timestamp becomes an assumption.

   A recipe with at least one assumed step is `import: teilweise` with the reason "n of m steps assumed". The markers are part of the step text, so the fingerprint ([ADR 0006](0006-hand-edits-and-the-import-fingerprint.md)) covers them like any text. The video is never stored in the vault. Frames may be kept later as step images (#172).

3. **Own AI in the plugin (phase 2), without downloading from platforms.**
   - (a) **YouTube link to Gemini:** a second request path to Gemini's own API with the same key. Only the link goes to Google.
   - (b) **A video file from the user:** saved from the app and chosen or shared into the import. It goes to Gemini, or to OpenRouter as a video part, with a size limit of about 40 MB on mobile.
   - (c) **TikTok's own subtitles** from the page the plugin already loads, as extra text for any AI.
   - Each AI preset says whether it takes video, only frames, or neither, and the import offers only what works. Sending a video is opt-in, with a note that it shows faces and voices and how the provider uses the data.
4. **Frames and sound in the plugin (phase 3)** for AIs without video, only after a device test on iOS and Android.
5. **Not done.** The plugin itself does not download videos from Instagram, TikTok or YouTube and sends no cookies or tokens of a platform. That would cross ADR 0005 and break all the time. A later change would need a new decision.

## Consequences

- With the processor, recipes shown only in a video become usable without anything new in the plugin. The improvement arrives as a proposal like today ([ADR 0007](0007-improvements-arrive-as-proposals.md)), with markers that show what was seen and what was guessed.
- The video goes to Apify and to the AI the user set up (Gemini or Claude). Both must be named in the README and in the processor's own docs.
  - On the Gemini free tier, Google may use the data to improve its products.
  - The cloud environment needs the CDN addresses of Instagram and TikTok on its list of allowed domains, plus the Gemini key as a network secret. The user sets both up once (guide in the user guide).
- The evidence check, the markers and the request builders are pure functions with tests. The app (#16) can use them unchanged. Only the download and the request go through `requestUrl`.
- Phase 2 adds a request path (Gemini's own API: `…/v1beta/models/{model}:generateContent`) and a new kind of import (video file). Both are listed in the README before they ship.
- Music-only reels with fast cuts will still leave some steps assumed. That is honest, and the markers say so.
- Risks:
  - Apify can stop delivering `videoUrl`.
  - Gemini's timestamps on fast cuts are untested.
  - Large files on mobile.
  - Free-tier limits that only AI Studio shows.

## Open for the decision

- Is the marker format right (`(Video 0:12)`, `(Annahme: …)`), and does a single assumed step really make the recipe `teilweise`?
- Should Gemini as the "eye" be the default in the routine (needs a Gemini key as a secret), or should Claude with frames be the default (no extra key, more of the Claude quota)?
- Phase 2 order: video file first (works for every platform) or YouTube link first (smallest)?
