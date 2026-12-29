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
    "Your routine gets the post's video from Apify and downloads it. An AI watches it and writes the recipe.",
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
    "No Gemini key: Claude sees about one frame per second, at most 30, and the platform's subtitles. Speech is not recognised, so reels with only music have many added steps.",
  videoHelpMissing5: "YouTube without a key: only the description is read.",
  videoHelpWhereH: "Where the result shows up",
  videoHelpWhere:
    "Usually on the recipe page, as a proposal for the recipe the plugin wrote first. On the device that started the import it is applied at once if you changed nothing by hand, and you can undo it. Otherwise it waits until you have looked at it and applied it. If the plugin could not read the post at all, the result arrives as a new recipe.",
  videoHelpConfirmH: "Confirming added steps",
  videoHelpConfirm:
    "Each step ends with (Video 0:12) if it was seen or heard in the video, or with (Assumption: why) if the import added it. Until you confirm them, the recipe carries the mark “Steps added” in the overview. On the recipe page, “Show” jumps to the first added step. If the steps are fine, tap “That's right”. The marks stay in the text. You can undo it.",
  videoHelpImportLine: "The AI can watch the video.",
  videoHelpImportLink: "How video reading works",
  assumptionsLine: "The import added {n} of {m} steps. They are marked in the recipe.",
  assumptionsLineOne: "The import added {n} of {m} steps. That step is marked in the recipe.",
  assumptionsShow: "Show",
  assumptionsShowName: "Show the first added step",
  assumptionsOthers: "The recipe stays “partial” for other reasons.",
  assumptionsConfirm: "That's right",
  assumptionsConfirmName: "That's right, confirm the added steps",
  assumptionsBadge: "Steps added",
  assumptionsConfirmed: "Added steps confirmed.",
  assumptionsNotConfirmed: "The added steps could not be confirmed. The note changed or is being improved.",
  assumptionsChanged: "The steps changed. Please look at them again.",
  assumptionsForeign: "The note has a confirmation from a newer version. It is not overwritten.",
  assumptionsFormat: "This note cannot be changed safely here: its header is read in two ways.",
  assumptionsWaiting: "The improvement is running or waits for you. Confirm after that.",
  assumptionsUndone: "Confirmation taken back.",
};
