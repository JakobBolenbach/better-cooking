// The plugin as `SettingsStore` (src/settingsStore.ts): what the settings tab and the page "Settings" of the view read and write.
import { MAIN_ID } from "./aiProfiles";
import type BetterCookingPlugin from "./main";
import { AI_KEY_ID } from "./ai";
import { aiKeyNeeded, currentPreset } from "./aiPresets";
import { presetHint } from "./aiPresetHint";
import { tr } from "./i18n";
import { processorName } from "./processor";
import { storeSecret } from "./secretSave";
import type { SettingsStore } from "./settingsStore";

export function pluginStore(p: BetterCookingPlugin): SettingsStore {
  return {
    settings: () => p.settings,
    save: (patch) => p.save(patch),
    secretSaved: (id) => !!p.secret(id),
    setSecret: (id, name, value) =>
      storeSecret(
        p,
        id,
        name,
        value,
        // The key of the own AI is bound to the address it was saved for.
        id === AI_KEY_ID ? (v) => p.aiService.bindAiKey(!!v, MAIN_ID) : undefined,
        value ? tr("setSecretStored", { name }) : undefined,
      ),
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
        currentPreset(p.settings),
        p.aiService.aiKeyUse(undefined, undefined, MAIN_ID),
        aiKeyNeeded(p.settings),
      );
      const text = hint.unconfirmed ?? hint.warning;
      return text ? { text, confirmable: !!hint.unconfirmed } : null;
    },
    confirmAiKey: () => {
      p.aiService.bindAiKey(true, MAIN_ID);
      void p.save({});
    },
    noteLang: () => p.noteLang(),
    noteFormat: () => p.noteFormat(),
  };
}
