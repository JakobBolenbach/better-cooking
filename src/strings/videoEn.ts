// English strings of the video part (ADR 0011).
import type { videoDe } from "./videoDe";

export const videoEn: Record<keyof typeof videoDe, string> = {
  videoHelpRow: "How video reading works",
  videoHelpRowDesc: "What the AI does with videos, what you need and what it costs.",
  videoHelpTitle: "How video reading works",
  videoHelpIntro:
    "Many recipe reels show the preparation only in the video. With a processor, an AI can watch the video for you.",
  videoHelpDoesH: "What happens",
  videoHelpDoes:
    "Your routine gets the post's video from Apify and downloads it. An AI watches it and writes the recipe. It comes back to you as a proposal.",
  videoHelpNeedH: "What you need",
  videoHelpNeed1: "Your Claude routine. It is set up in this plugin.",
  videoHelpNeed2: "An Apify account. Apify hands over the video.",
  videoHelpNeed3: "The video addresses of Instagram and TikTok on the allowed domains list of the cloud environment.",
  videoHelpNeed4:
    "Optional: a Google Gemini key, stored there as a network secret. Without it Claude looks at single frames.",
  videoHelpCostH: "What it costs",
  videoHelpCost:
    "Per reel: Apify charges a small fee for the post (see your Apify plan). Gemini is free within Google's free tier, otherwise about half a cent for a minute of video. Without Gemini the frames count against your Claude quota.",
  videoHelpDataH: "Where your data goes",
  videoHelpData:
    "The video goes to Apify and to Google (Gemini) or Anthropic (Claude). Faces and voices in it go too. On the free tier, Google may use the data to improve its products.",
  videoHelpMissingH: "If a part is missing",
  videoHelpMissing1: "No routine: the plugin reads only the text of the post.",
  videoHelpMissing2: "No Apify: there is no video, only the text of the post is read.",
  videoHelpMissing3: "Domains not allowed: the download fails, only the text of the post is read.",
  videoHelpMissing4:
    "No Gemini key: Claude sees about one frame per second, at most 30, and the platform's subtitles. Speech is not recognised, so reels with only music stay mostly assumed.",
  videoHelpMissing5: "YouTube without a key: only the description is read.",
  videoHelpWhereH: "Where the result shows up",
  videoHelpWhere: "On the recipe page, as a proposal. Look at it, then apply it. Nothing changes before that.",
  videoHelpConfirmH: "Confirming assumptions",
  videoHelpConfirm:
    "Each step ends with (Video 0:12) if it was seen or heard in the video, or with (Assumption: why) if it was guessed. A recipe with guessed steps stays “partial”. If the guessed steps are right, tap “Assumptions are right” on the recipe page. The marks stay in the text. You can undo it.",
  videoHelpImportLine: "The AI can watch the video.",
  videoHelpImportLink: "How video reading works",
  assumptionsLine: "{n} of {m} steps are assumptions.",
  assumptionsOthers: "The recipe stays “partial” for other reasons.",
  assumptionsConfirm: "Assumptions are right",
  assumptionsConfirmed: "Assumptions confirmed.",
  assumptionsNotConfirmed: "The assumptions could not be confirmed. The note changed or is being improved.",
  assumptionsUndone: "Confirmation taken back.",
};
