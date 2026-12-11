// The settings about importing recipes and the own AI (#250): processor, tokens, jobs, sync, address and model of the AI.
// Part of the one definition (src/settingsSpec.ts); the rest is in src/settingsSpecsApp.ts.
import { endpointValid, AI_KEY_ID, type AiProvider } from "./ai";
import { keyOrigin } from "./aiKeyBinding";
import { AI_PICTURES, imageSupport, pictureChoice, pictureWrite, type AiPictures } from "./aiImage";
import { OTHER_PRESET, currentPreset } from "./aiPresets";
import { tr } from "./i18n";
import {
  CLAUDE_TOKEN_ID,
  DEFAULT_REPO,
  DEFAULT_ROUTINE,
  GITHUB_TOKEN_ID,
  routineValid,
  type Processor,
} from "./processor";
import { toggle, type SettingSpec } from "./settingsSpec";
import type { Settings } from "./settings";
import type { SettingsStore } from "./settingsStore";

/** Claude or GitHub is set up (or jobs are waiting): the rows about tokens' effects make sense. */
const viaGit = (st: SettingsStore) => {
  const r = st.ready();
  return r.claude || r.github || st.settings().jobs.length > 0;
};

/** The own AI's provider has an images endpoint: the settings about its pictures make sense. */
const aiOf = (s: Settings) => ({ provider: s.aiProvider, endpoint: s.aiEndpoint, model: s.aiModel });
const canPicture = (st: SettingsStore) => !!imageSupport(aiOf(st.settings()));
/**
 * What the picture rows depend on, for the redraw of the tab: whether the provider can make pictures, which images model it
 * has and which address the consent is bound to. Not the choice itself: the picture rows save without a redraw, so the choice
 * they show is already what counts, and only an address that rebinds it makes them stale.
 */
const picturesShown = (s: Settings) => {
  const ai = aiOf(s);
  const support = imageSupport(ai);
  return support ? `${support.model}|${keyOrigin(ai)}` : "";
};

const PICTURE_LABEL = { ask: "setPicAsk", on: "setPicOn", off: "setPicOff" } as const;

/** The text of a setting that is empty when it has its default (the field shows a placeholder then). */
const unlessDefault = (v: string, def: string) => (v === def ? "" : v);

export const IMPORT_SPECS: SettingSpec[] = [
  toggle("readWebsitesLocally", "ai", "setReadLocally", "briefReadLocally", "setReadLocallyDesc"),
  {
    id: "processor",
    category: "ai",
    brief: "briefProcessor",
    name: "setProcessor",
    aliases: ["Claude", "GitHub"],
    keys: ["processor"],
    desc: (st) => {
      const active = st.processorName();
      return tr("setProcessorDesc", {
        active: active ?? (st.settings().processor === "none" ? tr("setProcessorNoAi") : tr("setProcessorNone")),
      });
    },
    type: "select",
    options: () => [
      ["auto", tr("modeAuto")],
      ["none", tr("setNone")],
      ["claude", "Claude"],
      ["github", tr("setGithubAction")],
      ["ai", tr("setOwnAi")],
    ],
    get: (st) => st.settings().processor,
    set: (st, v) => st.save({ processor: v as Processor }),
  },
  toggle("instantFirstVersion", "ai", "setInstant", "briefInstant", "setInstantDesc", {
    visible: (st) => {
      const r = st.ready();
      const p = st.settings().processor;
      return (r.claude || r.github) && p !== "ai" && p !== "none";
    },
  }),
  {
    id: CLAUDE_TOKEN_ID,
    category: "ai",
    brief: "briefClaudeToken",
    name: "setClaudeToken",
    desc: () => tr("setClaudeTokenDesc"),
    keys: [],
    type: "secret",
    placeholder: "sk-ant-oat01-…",
  },
  {
    id: "routine",
    category: "ai",
    brief: "briefRoutine",
    name: "setRoutineId",
    desc: () => tr("setRoutineIdDesc"),
    keys: ["routine"],
    type: "text",
    placeholder: () => "trig_…",
    get: (s) => unlessDefault(s.routine, DEFAULT_ROUTINE),
    parse: (v) => {
      const id = v.trim();
      return id && !routineValid(id)
        ? { ok: false, hint: tr("setInvalid") }
        : { ok: true, patch: { routine: id || DEFAULT_ROUTINE } };
    },
  },
  {
    id: GITHUB_TOKEN_ID,
    category: "ai",
    brief: "briefGithubToken",
    name: "setGithubToken",
    desc: () => tr("setGithubTokenDesc"),
    keys: [],
    type: "secret",
    placeholder: "github_pat_…",
  },
  {
    id: "repo",
    category: "ai",
    brief: "briefRepo",
    name: "setRepo",
    desc: () => tr("setRepoDesc"),
    keys: ["repo"],
    type: "text",
    placeholder: () => tr("setRepoPlaceholder"),
    get: (s) => unlessDefault(s.repo, DEFAULT_REPO),
    parse: (v) => ({ ok: true, patch: { repo: v.trim() || DEFAULT_REPO } }),
  },
  {
    id: "openJobs",
    category: "ai",
    brief: "briefOpenJobs",
    name: "setOpenJobs",
    desc: (st) => tr("setOpenJobsDesc", { n: st.settings().jobs.length }),
    keys: ["jobs"],
    visible: (st) => st.settings().jobs.length > 0,
    type: "button",
    label: "setRemoveAll",
    run: (st) => st.save({ jobs: [] }),
  },
  toggle("syncWhileImporting", "ai", "setSync", "briefSync", "setSyncDesc", { visible: viaGit }),
  {
    id: "aiList",
    category: "ai",
    brief: "aiListBrief",
    name: "aiListName",
    desc: () => tr("aiListDesc"),
    aliases: ["Gemini", "Anthropic", "OpenAI"],
    keys: ["aiProfiles", "aiDefault"],
    type: "custom",
  },
  {
    id: "aiPreset",
    category: "ai",
    name: "setAiPreset",
    desc: () => tr("setAiPresetDesc"),
    keys: ["aiPreset"],
    viewStep: "ai",
    type: "custom",
  },
  {
    id: "aiProvider",
    category: "ai",
    brief: "briefProvider",
    name: "setAiProvider",
    keys: ["aiProvider", "aiPreset"],
    visible: (st) => currentPreset(st.settings()).id === OTHER_PRESET,
    redrawWhen: picturesShown,
    type: "select",
    options: () => [
      ["anthropic", tr("setAiAnthropic")],
      ["openai", tr("setAiOpenai")],
    ],
    get: (st) => st.settings().aiProvider,
    set: (st, v) => st.save({ aiProvider: v as AiProvider, aiPreset: OTHER_PRESET }),
  },
  {
    id: "aiEndpoint",
    category: "ai",
    notice: "aiKey",
    brief: "briefEndpoint",
    name: "setAiEndpoint",
    desc: () => tr("setAiEndpointDesc"),
    keys: ["aiEndpoint"],
    redrawWhen: picturesShown,
    type: "text",
    placeholder: () => "https://…",
    get: (s) => s.aiEndpoint,
    parse: (v) =>
      endpointValid(v)
        ? { ok: true, patch: { aiEndpoint: v.trim() } }
        : { ok: false, hint: tr("setAiEndpointInvalid") },
  },
  {
    id: "aiModel",
    category: "ai",
    brief: "briefModel",
    name: "setAiModel",
    desc: () => tr("setAiModelDesc"),
    keys: ["aiModel"],
    redrawWhen: picturesShown,
    type: "text",
    placeholder: () => "",
    get: (s) => s.aiModel,
    parse: (v) => ({ ok: true, patch: { aiModel: v.trim() } }),
  },
  {
    id: "aiPictures",
    category: "ai",
    brief: "briefAiPictures",
    name: "setAiPictures",
    desc: () => tr("setAiPicturesDesc"),
    keys: ["aiPictures", "aiImageModel", "aiPicturesFor"],
    visible: (st) => canPicture(st),
    type: "select",
    options: () => AI_PICTURES.map((v) => [v, tr(PICTURE_LABEL[v])]),
    get: (st) => pictureChoice(aiOf(st.settings()), st.settings()).mode,
    set: (st, v) => st.save(pictureWrite(aiOf(st.settings()), st.settings(), { aiPictures: v as AiPictures })),
  },
  {
    id: "aiImageModel",
    category: "ai",
    brief: "briefAiImageModel",
    name: "setAiImageModel",
    desc: () => tr("setAiImageModelDesc"),
    keys: ["aiPictures", "aiImageModel", "aiPicturesFor"],
    visible: (st) => canPicture(st),
    type: "text",
    placeholder: () => "",
    get: (s) => pictureChoice(aiOf(s), s).model,
    parse: (v, s) => ({ ok: true, patch: pictureWrite(aiOf(s), s, { aiImageModel: v.trim() }) }),
  },
  toggle("findPhotos", "ai", "setFindPhotos", "briefFindPhotos", "setFindPhotosDesc"),
  {
    id: AI_KEY_ID,
    category: "ai",
    name: "setAiKey",
    desc: () => tr("setAiKeyDesc"),
    keys: [],
    viewStep: "ai",
    type: "secret",
    placeholder: "sk-…",
  },
  {
    id: "aiTest",
    category: "ai",
    name: "setAiTest",
    desc: () => tr("setAiTestDesc"),
    keys: [],
    viewStep: "ai",
    type: "custom",
  },
];
