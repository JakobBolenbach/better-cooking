// The plugin as `SettingsStore` (src/settingsStore.ts): what the settings tab and the page "Settings" of the view read and write.
import { profileOfSecret, secretIdOf, splitFlat } from "./aiProfiles";
import type BetterCookingPlugin from "./main";
import { AI_KEY_ID } from "./ai";
import { aiKeyNeeded, currentPreset } from "./aiPresets";
import { presetHint } from "./aiPresetHint";
import { tr } from "./i18n";
import { processorName } from "./processor";
import { storeSecret } from "./secretSave";
import type { SettingsStore } from "./settingsStore";

/**
 * The AI rows (provider, address, model, key, pictures, test) show and edit the AI chosen for editing in the list "My AIs"
 * (ADR 0022 plan step 3): the settings carry its values in the flat keys, a change of them goes to that profile, and the
 * key row reads and writes its secret slot.
 */
export function pluginStore(p: BetterCookingPlugin): SettingsStore {
  const editing = () => p.aiService.editingId();
  /** The secret id the row means: the AI key row (`AI_KEY_ID`) is the key of the AI being edited. */
  const slot = (id: string) => (id === AI_KEY_ID ? secretIdOf(editing()) : id);
  return {
    settings: () => ({ ...p.settings, ...p.aiService.flat(editing()) }),
    save: async (patch) => {
      const { flat, rest } = splitFlat(patch);
      if (Object.keys(flat).length) await p.aiService.saveFlat(editing(), flat);
      if (Object.keys(rest).length || !Object.keys(flat).length) await p.save(rest);
    },
    secretSaved: (id) => !!p.secret(slot(id)),
    setSecret: (id, name, value) => {
      const secret = slot(id);
      const profile = profileOfSecret(secret);
      return storeSecret(
        p,
        secret,
        name,
        value,
        // The key of an AI is bound to the address of that AI.
        profile ? (v) => p.aiService.bindAiKey(!!v, profile) : undefined,
        value ? tr("setSecretStored", { name }) : undefined,
      );
    },
    volume: () => p.timers.volume(),
    setVolume: (v) => p.timers.setVolume(v),
    testSound: () => p.timers.testSound(),
    fetchAuto: () => p.priceFetch.autoChosen(),
    setFetchAuto: (on) => p.priceFetch.setAuto(on),
    ready: () => {
      const r = p.processorInfo().ready;
      return { claude: r.claude, github: r.github };
    },
    processorName: () => {
      const a = p.processor();
      return a ? processorName(a) : null;
    },
    listPath: (kind) => p.lists.choice(kind).path,
    aiKeyNotice: () => {
      const hint = presetHint(
        currentPreset(p.aiService.flat(editing())),
        p.aiService.aiKeyUse(undefined, undefined, editing()),
        aiKeyNeeded(p.aiService.flat(editing())),
      );
      const text = hint.unconfirmed ?? hint.warning;
      return text ? { text, confirmable: !!hint.unconfirmed } : null;
    },
    confirmAiKey: () => {
      p.aiService.bindAiKey(true, editing());
      void p.save({});
    },
    noteLang: () => p.noteLang(),
    noteFormat: () => p.noteFormat(),
  };
}
