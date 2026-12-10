// The own AI of the plugin (ADR 0005, ADR 0022): which AI the settings name, the key that may go to it, the connection
// test and the requests of "What can I cook?" and its pictures. Moved out of src/main.ts (ADR 0022, plan step 0); the
// rules themselves are in src/ai.ts, src/aiKeyBinding.ts, src/aiPresets.ts and src/aiImage.ts.
import type { App } from "obsidian";
import { AI_KEY_ID, aiReady, type AiSettings } from "./ai";
import { pictureAnswer, pictureChoice, pictureQuestion } from "./aiImage";
import { AI_KEY_HOST_STORAGE, candidateKeyUse, keyOrigin, keyUse, type KeyUse } from "./aiKeyBinding";
import { aiKeyNeeded, currentPreset, presetName } from "./aiPresets";
import type { TestResult } from "./aiTest";
import { haveWithAi, suggestWithAi, testConnection } from "./aiImport";
import type { NoteFormat, NoteLang } from "./noteFormat";
import type { Settings } from "./settings";
import type { AiFields } from "./setup";

/** What the service needs of the plugin. */
export interface AiHost {
  app: Pick<App, "loadLocalStorage" | "saveLocalStorage">;
  readonly settings: Settings;
  secret(id: string): string | null;
  save(change: Partial<Settings>): Promise<void>;
  noteFormat(): NoteFormat;
}

export class AiService {
  constructor(private p: AiHost) {}

  /** The address and model of the AI in the settings. */
  ai(): AiSettings {
    const s = this.p.settings;
    return { provider: s.aiProvider, endpoint: s.aiEndpoint, model: s.aiModel };
  }

  /**
   * The saved AI key and whether it may go to the address now in the settings (bound to its host, #197); or to another
   * address (`ai`, `preset`: a candidate the first-start guide tests before it saves anything).
   */
  aiKeyUse(ai: AiSettings = this.ai(), preset: string = this.p.settings.aiPreset): KeyUse {
    const app = this.p.app;
    const use = keyUse(this.p.secret(AI_KEY_ID), app.loadLocalStorage(AI_KEY_HOST_STORAGE), ai, preset);
    // A key from before the binding, with no provider chosen yet (settings from before presets): the address it was set up with.
    if (use.bindTo) app.saveLocalStorage(AI_KEY_HOST_STORAGE, use.bindTo);
    return use;
  }

  /** The key to send to the AI; null if there is none or it belongs to another provider. */
  aiKey(): string | null {
    return this.aiKeyUse().key;
  }

  /** A new key was saved or confirmed (`true`), or removed (`false`): it belongs to the address now in the settings. */
  bindAiKey(saved: boolean) {
    this.p.app.saveLocalStorage(AI_KEY_HOST_STORAGE, saved ? keyOrigin(this.ai()) || null : null);
  }

  /** The own AI can be used, whatever the processor setting says (translations, #10). */
  aiAvailable(): boolean {
    return aiReady(this.ai(), !!this.aiKey(), aiKeyNeeded(this.p.settings));
  }

  /**
   * The connection test (#197), one tiny request, only on the user's click: for the settings now, or for a candidate that
   * is not saved (`key`: a key typed but not saved; without one the saved key goes only to the origin it is bound to).
   * Used by the settings tab and the first-start guide.
   */
  testAi(candidate?: { fields: AiFields; key: string }): Promise<TestResult> {
    const f = candidate?.fields ?? this.p.settings;
    const ai = { provider: f.aiProvider, endpoint: f.aiEndpoint, model: f.aiModel };
    const use = candidate
      ? candidateKeyUse(
          this.p.secret(AI_KEY_ID),
          this.p.app.loadLocalStorage(AI_KEY_HOST_STORAGE),
          ai,
          f.aiPreset,
          candidate.key,
        )
      : this.aiKeyUse();
    return testConnection(ai, use, aiKeyNeeded(f), presetName(currentPreset(f)));
  }

  /** "What can I cook?" (#249): the ingredients named in a text, read by the own AI (only on the user's click). */
  readHave(text: string, lang: NoteLang) {
    return haveWithAi(this.ai(), this.aiKey(), text, lang);
  }

  /** "What can I cook?" (#249, part 2): recipe ideas for what is at home, from the own AI (only on the user's click). */
  suggestRecipes(items: string[], given: string[]) {
    return suggestWithAi(this.ai(), this.aiKey(), items, this.p.noteFormat().lang, given);
  }

  /** What to ask before the first picture of the own AI (its price); undefined: nothing to ask (ADR 0013). */
  pictureQuestion() {
    return pictureQuestion(this.ai(), pictureChoice(this.ai(), this.p.settings).mode);
  }

  /** The user's answer to the cost question: remembered in the setting "Pictures from your AI". */
  async answerPictures(on: boolean) {
    await this.p.save(pictureAnswer(this.ai(), this.p.settings, on));
  }
}
