// The own AIs of the plugin (ADR 0005, ADR 0022): the profiles of the settings, the key of each in the secret storage and
// whether it may go to the profile's address, which profile an action uses, the connection test and the requests of
// "What can I cook?" and its pictures. The rules themselves are in src/aiProfiles.ts, src/ai.ts, src/aiKeyBinding.ts,
// src/aiPresets.ts and src/aiImage.ts.
import type { App } from "obsidian";
import { aiReady, type AiSettings } from "./ai";
import { pictureAnswer, pictureChoice, pictureQuestion } from "./aiImage";
import { candidateKeyUse, keyOrigin, keyUse, type KeyUse } from "./aiKeyBinding";
import { aiKeyNeeded, currentPreset, presetName } from "./aiPresets";
import {
  MAIN_ID,
  NO_FLAT_AI,
  aiOf,
  bindingKeyOf,
  defaultProfile,
  flatOf,
  mirrorOf,
  secretIdOf,
  type AiProfile,
  type FlatAi,
} from "./aiProfiles";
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

  /** The AIs the user set up, in the order of the list. */
  profiles(): AiProfile[] {
    return this.p.settings.aiProfiles ?? [];
  }

  /** The id of the default AI (`main` while there is none: the slot of the key of earlier versions). */
  defaultId(): string {
    return defaultProfile(this.profiles(), this.p.settings.aiDefault)?.id ?? MAIN_ID;
  }

  /**
   * The AI an action uses (ADR 0022 decision 1): the default if it is ready on this device, else the first that is (the
   * default may have no key here), else the default.
   */
  useId(): string {
    const def = this.defaultId();
    if (this.ready(def)) return def;
    return this.profiles().find((x) => this.ready(x.id))?.id ?? def;
  }

  /**
   * The AI an action sends to, in one piece: the profile, its address and model, and its key (only if bound to that
   * address). Callers take `ai` and `key` from one call, so a key never meets another profile's address (ADR 0022
   * decision 6), whatever changes between two calls.
   */
  use(id: string = this.useId()): { id: string; ai: AiSettings; key: string | null } {
    return { id, ai: this.ai(id), key: this.aiKey(id) };
  }

  /** The settings of a profile in the shape of the flat keys (empty for an id that is not set up). */
  flat(id: string = this.useId()): FlatAi {
    const profile = this.profiles().find((x) => x.id === id);
    return profile ? flatOf(profile) : NO_FLAT_AI;
  }

  /** Address and model of a profile, as the requests take them. */
  ai(id: string = this.useId()): AiSettings {
    const f = this.flat(id);
    return aiOf({ provider: f.aiProvider, endpoint: f.aiEndpoint, model: f.aiModel });
  }

  /**
   * The saved key of a profile and whether it may go to its address (bound to its host, #197); or to another address (`ai`,
   * `preset`: a candidate the first-start guide tests before it saves anything). The silent binding of a key from before
   * presets (an empty preset) holds only for `main` (ADR 0022 decision 1).
   */
  aiKeyUse(ai?: AiSettings, preset?: string, id: string = this.useId()): KeyUse {
    const app = this.p.app;
    const f = this.flat(id);
    const chosen = preset ?? f.aiPreset;
    const use = keyUse(
      this.p.secret(secretIdOf(id)),
      app.loadLocalStorage(bindingKeyOf(id)),
      ai ?? this.ai(id),
      chosen || (id === MAIN_ID ? "" : "other"),
    );
    // A key from before the binding, with no provider chosen yet (settings from before presets): the address it was set up with.
    if (use.bindTo) app.saveLocalStorage(bindingKeyOf(id), use.bindTo);
    return use;
  }

  /** The key to send to a profile's address; null if there is none or it belongs to another provider. */
  aiKey(id: string = this.useId()): string | null {
    return this.aiKeyUse(undefined, undefined, id).key;
  }

  /** A new key of a profile was saved or confirmed (`true`), or removed (`false`): it belongs to the profile's address now. */
  bindAiKey(saved: boolean, id: string = this.defaultId()) {
    this.p.app.saveLocalStorage(bindingKeyOf(id), saved ? keyOrigin(this.ai(id)) || null : null);
  }

  /** A profile can be used on this device: a model, a valid address, a key bound to it where one is needed. */
  ready(id: string): boolean {
    return aiReady(this.ai(id), !!this.aiKey(id), aiKeyNeeded(this.flat(id)));
  }

  /** Some own AI can be used, whatever the processor setting says (translations, #10). */
  aiAvailable(): boolean {
    return this.profiles().some((x) => this.ready(x.id));
  }

  /**
   * The connection test (#197), one tiny request, only on the user's click: for a profile, or for a candidate that is not
   * saved (`key`: a key typed but not saved; without one the saved key goes only to the origin it is bound to). Used by the
   * settings tab and the first-start guide.
   */
  testAi(candidate?: { fields: AiFields; key: string }, id: string = this.defaultId()): Promise<TestResult> {
    const f = candidate?.fields ?? this.flat(id);
    const ai = { provider: f.aiProvider, endpoint: f.aiEndpoint, model: f.aiModel };
    const use = candidate
      ? candidateKeyUse(
          this.p.secret(secretIdOf(id)),
          this.p.app.loadLocalStorage(bindingKeyOf(id)),
          ai,
          // The silent binding of a key from before presets holds only for `main`, as in `aiKeyUse`.
          f.aiPreset || (id === MAIN_ID ? "" : "other"),
          candidate.key,
        )
      : this.aiKeyUse(undefined, undefined, id);
    return testConnection(ai, use, aiKeyNeeded(f), presetName(currentPreset(f)));
  }

  /** The picture settings of a profile (ADR 0013, per profile since ADR 0022) with the setting "Find photos". */
  pictures(id: string = this.useId()) {
    return { ...this.flat(id), findPhotos: this.p.settings.findPhotos };
  }

  /** "What can I cook?" (#249): the ingredients named in a text, read by the own AI (only on the user's click). */
  readHave(text: string, lang: NoteLang) {
    const u = this.use();
    return haveWithAi(u.ai, u.key, text, lang);
  }

  /** "What can I cook?" (#249, part 2): recipe ideas for what is at home, from the own AI (only on the user's click). */
  suggestRecipes(items: string[], given: string[]) {
    const u = this.use();
    return suggestWithAi(u.ai, u.key, items, this.p.noteFormat().lang, given);
  }

  /** What to ask before the first picture of the own AI (its price); undefined: nothing to ask (ADR 0013). */
  pictureQuestion() {
    return pictureQuestion(this.ai(), pictureChoice(this.ai(), this.flat()).mode);
  }

  /** The user's answer to the cost question: remembered in the picture settings of the AI that asked. */
  async answerPictures(on: boolean) {
    const id = this.useId();
    const s = pictureAnswer(this.ai(id), this.flat(id), on);
    await this.saveProfile(id, { pictures: s.aiPictures, imageModel: s.aiImageModel, picturesFor: s.aiPicturesFor });
  }

  /** Changes one profile and writes the mirror of `main` for older versions. */
  async saveProfile(id: string, change: Partial<Omit<AiProfile, "id">>) {
    const next = this.profiles().map((x) => (x.id === id ? { ...x, ...change } : x));
    await this.p.save({ aiProfiles: next, ...mirrorOf(next) });
  }
}
