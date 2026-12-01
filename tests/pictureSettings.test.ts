// The write paths of the picture consent and the image model (ADR 0013, #267): the settings rows and the cost question
// must bind them to the provider's address, so an answer given for one provider never counts for another.
import { describe, expect, it } from "vitest";

import { pictureAnswer, pictureChoice } from "../src/aiImage";
import { commitSetting, settingValue } from "../src/settingsSpec";
import { SETTING_SPECS } from "../src/settingsSpecs";
import { keyOrigin } from "../src/aiKeyBinding";
import { DEFAULTS, type Settings } from "../src/settings";
import { fakeStore } from "./settingsStoreFake";

const spec = (id: string) => SETTING_SPECS.find((s) => s.id === id)!;
const OPENAI = "https://api.openai.com/v1";
const GEMINI = "https://generativelanguage.googleapis.com/v1beta/openai";
const ai = (s: Settings) => ({ provider: s.aiProvider, endpoint: s.aiEndpoint, model: s.aiModel });
// Consent "on" and a model were given while OpenAI was set; the provider is Gemini now.
const staleForGemini: Partial<Settings> = {
  aiProvider: "openai",
  aiEndpoint: GEMINI,
  aiPictures: "on",
  aiImageModel: "gpt-image-2",
  aiPicturesFor: "https://api.openai.com",
};

describe("the settings rows", () => {
  it("an old consent is not shown for another provider: 'Ask once' and an empty image model", () => {
    const st = fakeStore(staleForGemini);
    expect(settingValue(spec("aiPictures"), st)).toBe("ask");
    expect(settingValue(spec("aiImageModel"), st)).toBe("");
  });

  it("choosing a consent binds it to the address and does not revive the old image model", async () => {
    const st = fakeStore(staleForGemini);
    await commitSetting(spec("aiPictures"), st, "on");
    const s = st.settings();
    expect(s.aiPicturesFor).toBe(keyOrigin(ai(s)));
    expect(s.aiPicturesFor).not.toBe("https://api.openai.com");
    expect(s.aiPictures).toBe("on");
    expect(s.aiImageModel).toBe("");
    expect(pictureChoice(ai(s), s)).toEqual({ mode: "on", model: "" });
  });

  it("typing an image model binds it to the address and does not carry the old consent over as 'on'", async () => {
    const st = fakeStore(staleForGemini);
    await commitSetting(spec("aiImageModel"), st, " my-image ");
    const s = st.settings();
    expect(s.aiPicturesFor).toBe(keyOrigin(ai(s)));
    expect(s.aiPictures).toBe("ask");
    expect(settingValue(spec("aiImageModel"), st)).toBe("my-image");
    expect(settingValue(spec("aiPictures"), st)).toBe("ask");
  });

  it("for the same provider the other value stays", async () => {
    const st = fakeStore({ ...staleForGemini, aiEndpoint: OPENAI });
    await commitSetting(spec("aiImageModel"), st, "my-image");
    expect(settingValue(spec("aiPictures"), st)).toBe("on");
    await commitSetting(spec("aiPictures"), st, "off");
    expect(settingValue(spec("aiImageModel"), st)).toBe("my-image");
  });
});

describe("the answer to the cost question (pictureAnswer, used by BetterCookingPlugin.answerPictures)", () => {
  it("binds the answer to the current provider and drops the image model of the old one", () => {
    const s = { ...DEFAULTS, ...staleForGemini };
    const patch = pictureAnswer(ai(s), s, false);
    expect(patch).toEqual({ aiPictures: "off", aiImageModel: "", aiPicturesFor: keyOrigin(ai(s)) });
    expect(pictureChoice(ai(s), { ...s, ...patch }).mode).toBe("off");
    expect(pictureAnswer(ai(s), s, true).aiPictures).toBe("on");
  });
});
