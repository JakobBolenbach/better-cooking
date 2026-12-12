// The own AIs of the plugin (ADR 0005, ADR 0022): the profiles of the settings, the key of each in the secret storage and
// whether it may go to the profile's address, which profile an action uses, the connection test and the requests of
// "What can I cook?" and its pictures. The rules themselves are in src/aiProfiles.ts, src/ai.ts, src/aiKeyBinding.ts,
// src/aiPresets.ts and src/aiImage.ts.
import type { App } from "obsidian";
import { aiReady, type AiSettings } from "./ai";
import { pictureAnswer, pictureChoice, pictureQuestion } from "./aiImage";
import { candidateKeyUse, keyOrigin, keyUse, type KeyUse } from "./aiKeyBinding";
import { AI_KINDS, pickFor, withChoice, readChoices, type AiKind, type AiPick } from "./aiChoice";
import { aiKeyNeeded, currentPreset, presetName } from "./aiPresets";
import { visionSupport } from "./aiVision";
import { LOCAL_KEYS } from "./localKeys";
import {
  MAIN_ID,
  MAX_PROFILES,
  NO_FLAT_AI,
  aiOf,
  bindingKeyOf,
  defaultProfile,
  flatOf,
  listPatch,
  mirrorOf,
  newProfile,
  duplicateProfile,
  profileEdit,
  profileLabels,
  removedPatch,
  secretIdOf,
  type AiProfile,
  type FlatAi,
} from "./aiProfiles";
import { tr } from "./i18n";
import type { TestResult } from "./aiTest";
import { haveWithAi, suggestWithAi, testConnection } from "./aiImport";
import type { NoteFormat, NoteLang } from "./noteFormat";
import type { Settings } from "./settings";
import type { AiFields } from "./setup";
import { trySetSecret } from "./secretStore";

/** What the service needs of the plugin. */
export interface AiHost {
  app: Pick<App, "loadLocalStorage" | "saveLocalStorage" | "secretStorage">;
  readonly settings: Settings;
  secret(id: string): string | null;
  save(change: Partial<Settings>): Promise<void>;
  noteFormat(): NoteFormat;
}

export class AiService {
  /** The profile the settings rows and the guided change edit (on this screen, not saved); "" is the default. */
  private editing = "";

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
  use(id: string): { id: string; ai: AiSettings; key: string | null } {
    return { id, ai: this.ai(id), key: this.aiKey(id) };
  }

  /** The settings of a profile in the shape of the flat keys (empty for an id that is not set up). */
  flat(id: string): FlatAi {
    const profile = this.profiles().find((x) => x.id === id);
    return profile ? flatOf(profile) : NO_FLAT_AI;
  }

  /** Address and model of a profile, as the requests take them. */
  ai(id: string): AiSettings {
    const f = this.flat(id);
    return aiOf({ provider: f.aiProvider, endpoint: f.aiEndpoint, model: f.aiModel });
  }

  /**
   * The saved key of a profile and whether it may go to its address (bound to its host, #197); or to another address (`ai`,
   * `preset`: a candidate the first-start guide tests before it saves anything). The silent binding of a key from before
   * presets (an empty preset) holds only for `main` (ADR 0022 decision 1).
   */
  aiKeyUse(ai: AiSettings | undefined, preset: string | undefined, id: string): KeyUse {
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
  aiKey(id: string): string | null {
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
  pictures(id: string) {
    return { ...this.flat(id), findPhotos: this.p.settings.findPhotos };
  }

  /**
   * The AI of a request, fixed at the click (call it before any await). Without an id (`undefined`: no choice was offered)
   * the AI an action uses without one (`useId`). An id the user chose that is no longer set up or not ready on this device
   * (a synced address left its key unbound) gives a message and nothing is sent, never another AI (ADR 0022 decision 6).
   */
  target(id: string | undefined): { ok: true; u: ReturnType<AiService["use"]> } | { ok: false; message: string } {
    if (id === undefined) return { ok: true, u: this.use(this.useId()) };
    if (this.profiles().some((x) => x.id === id) && this.ready(id)) return { ok: true, u: this.use(id) };
    const name = this.labels().get(id);
    return { ok: false, message: name ? tr("aiPickGone", { name }) : tr("aiPickGoneNoName") };
  }

  /**
   * The choice for a kind of action (ADR 0022 decision 2): which AIs fit, which is chosen (the one remembered on this device
   * for the kind, else the default) and what the picker shows. Read again at every render and at the click.
   */
  choice(kind: AiKind): AiPick {
    const labels = this.labels();
    const all = this.profiles().map((x) => ({
      id: x.id,
      label: labels.get(x.id) ?? x.name,
      ready: this.ready(x.id),
      vision: visionSupport(this.flat(x.id)),
    }));
    return pickFor(kind, all, this.defaultId(), readChoices(this.p.app.loadLocalStorage(LOCAL_KEYS.aiChoice))[kind]);
  }

  /** The user chose an AI for a kind of action: remembered on this device (never in data.json). */
  remember(kind: AiKind, id: string) {
    if (!AI_KINDS.includes(kind) || !this.profiles().some((x) => x.id === id)) return;
    this.p.app.saveLocalStorage(
      LOCAL_KEYS.aiChoice,
      withChoice(this.p.app.loadLocalStorage(LOCAL_KEYS.aiChoice), kind, id),
    );
  }

  /** "What can I cook?" (#249): the ingredients named in a text, read by the chosen AI (only on the user's click). */
  async readHave(text: string, lang: NoteLang, id: string | undefined) {
    const t = this.target(id);
    return t.ok ? haveWithAi(t.u.ai, t.u.key, text, lang) : t;
  }

  /** "What can I cook?" (#249, part 2): recipe ideas for what is at home, from the chosen AI (only on the user's click). */
  async suggestRecipes(items: string[], given: string[], id: string | undefined) {
    const t = this.target(id);
    return t.ok ? suggestWithAi(t.u.ai, t.u.key, items, this.p.noteFormat().lang, given) : t;
  }

  /** What to ask before the first picture of the chosen AI (its price); undefined: nothing to ask (also for an AI that is gone). */
  pictureQuestion(id: string | undefined) {
    const t = this.target(id);
    return t.ok ? pictureQuestion(t.u.ai, pictureChoice(t.u.ai, this.flat(t.u.id)).mode) : undefined;
  }

  /** The user's answer to the cost question: remembered in the picture settings of the AI that asked (nothing for one that is gone). */
  async answerPictures(on: boolean, id: string | undefined) {
    const t = this.target(id);
    if (!t.ok) return;
    const s = pictureAnswer(t.u.ai, this.flat(t.u.id), on);
    await this.saveProfile(t.u.id, {
      pictures: s.aiPictures,
      imageModel: s.aiImageModel,
      picturesFor: s.aiPicturesFor,
    });
  }

  /** The profile the settings rows edit: the one chosen with "Edit", else the default. */
  editingId(): string {
    return this.profiles().some((x) => x.id === this.editing) ? this.editing : this.defaultId();
  }

  /** Chooses the profile the settings rows edit. */
  edit(id: string) {
    this.editing = id;
  }

  /** The settings category is left: the rows edit the default AI again (the choice does not outlast the screen). */
  stopEditing() {
    this.editing = "";
  }

  /** The names shown for the profiles (src/aiProfiles.ts `profileLabels`). */
  labels(): Map<string, string> {
    return profileLabels(this.profiles(), tr("aiListNewAi"));
  }

  /** The state of a profile's key on this device, for the list: none needed, saved and bound, missing, or bound elsewhere. */
  keyState(id: string): "free" | KeyUse["state"] {
    return aiKeyNeeded(this.flat(id)) ? this.aiKeyUse(undefined, undefined, id).state : "free";
  }

  /** A key is saved in the slot of this profile on this device (whatever address it is bound to). */
  hasKey(id: string): boolean {
    return !!this.p.secret(secretIdOf(id));
  }

  /** A change of a profile's settings in the shape of the flat keys (the settings rows, the guided change). */
  async saveFlat(id: string, change: Partial<FlatAi>) {
    const patch = profileEdit(this.p.settings, id, change);
    if (Object.keys(patch).length) await this.p.save(patch);
  }

  /** Another AI can be added (at most `MAX_PROFILES`, ADR 0022 decision 3). */
  canAdd(): boolean {
    return this.profiles().length < MAX_PROFILES;
  }

  /** Adds an AI with nothing set up yet and chooses it for editing; returns its id, or undefined at the limit. */
  async add(): Promise<string | undefined> {
    if (!this.canAdd()) return undefined;
    const fresh = newProfile(this.profiles());
    await this.p.save(listPatch([...this.profiles(), fresh], this.p.settings.aiDefault || fresh.id));
    this.editing = fresh.id;
    return fresh.id;
  }

  /**
   * Adds a copy of an AI and chooses it for editing: the same provider, address, model and picture settings under a name
   * that is free (`duplicateProfile`), and the key copied on this device into the copy's own slot and bound to the same
   * origin (never a shared slot, ADR 0022 decision 1). The key is written before the profile, so nothing half-made stays:
   * if the secret storage refuses, no profile is added (`keyRefused`); if the profile cannot be saved, the key is removed
   * again. `keyCopied` is false when the AI had no key bound here (nothing to copy). `id` is undefined when nothing was
   * added (at the limit, an unknown id, or a refused key).
   */
  async duplicate(id: string): Promise<{ id?: string; keyCopied: boolean; keyRefused: boolean }> {
    const copy = this.canAdd() ? duplicateProfile(this.profiles(), id) : undefined;
    if (!copy) return { keyCopied: false, keyRefused: false };
    const key = this.aiKey(id);
    const origin = keyOrigin(this.ai(id));
    const slot = secretIdOf(copy.id);
    if (key && !this.writeSecret(slot, key)) return { keyCopied: false, keyRefused: true };
    if (key) this.p.app.saveLocalStorage(bindingKeyOf(copy.id), origin || null);
    try {
      await this.p.save(listPatch([...this.profiles(), copy], this.p.settings.aiDefault || copy.id));
    } catch (e) {
      if (key) {
        this.writeSecret(slot, "");
        this.p.app.saveLocalStorage(bindingKeyOf(copy.id), null);
      }
      throw e;
    }
    this.editing = copy.id;
    return { id: copy.id, keyCopied: !!key, keyRefused: false };
  }

  async setDefault(id: string) {
    if (this.profiles().some((x) => x.id === id)) await this.p.save({ aiDefault: id });
  }

  /**
   * Removes an AI on the user's click, with its key and the key's binding on this device: the only place that deletes a key
   * (ADR 0022 decision 1; a profile that disappears by sync keeps its key). False if the secret storage refused.
   */
  async remove(id: string): Promise<boolean> {
    if (!this.writeSecret(secretIdOf(id), "")) return false;
    this.p.app.saveLocalStorage(bindingKeyOf(id), null);
    if (this.editing === id) this.editing = "";
    await this.p.save(removedPatch(this.p.settings, id));
    return true;
  }

  /**
   * The other AIs whose key may be copied to `id`: a key bound here, and the same address origin (ADR 0022 decision 1). `at`:
   * the address `id` is about to get (the guide's draft), else the one it has.
   */
  keySources(id: string, at?: AiSettings): string[] {
    const origin = keyOrigin(at ?? this.ai(id));
    return this.profiles()
      .filter((x) => x.id !== id && !!origin && keyOrigin(this.ai(x.id)) === origin && !!this.aiKey(x.id))
      .map((x) => x.id);
  }

  /**
   * Writes the key of `from` into the slot of `to` without binding it (the guide binds after it saved the address the key
   * was meant for). `at`: the address `to` is about to get. False if `from` is not a source for that address, or the secret
   * storage refused.
   */
  writeKeyFrom(from: string, to: string, at?: AiSettings): boolean {
    const key = this.keySources(to, at).includes(from) ? this.aiKey(from) : null;
    return !!key && this.writeSecret(secretIdOf(to), key);
  }

  /** "Use the key of <other AI>": copies the key into the slot of `to` and binds it there. False if not allowed or refused. */
  copyKey(from: string, to: string): boolean {
    if (!this.writeKeyFrom(from, to)) return false;
    this.bindAiKey(true, to);
    return true;
  }

  /** Writes a secret ("" removes it); false if the secret storage refused. */
  private writeSecret(id: string, value: string): boolean {
    return trySetSecret(this.p.app.secretStorage, id, value);
  }

  /** Changes one profile and writes the mirror of `main` for older versions. */
  async saveProfile(id: string, change: Partial<Omit<AiProfile, "id">>) {
    const next = this.profiles().map((x) => (x.id === id ? { ...x, ...change } : x));
    await this.p.save({ aiProfiles: next, ...mirrorOf(next) });
  }
}
