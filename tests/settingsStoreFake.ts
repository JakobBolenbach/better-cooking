// A settings store in memory for the tests of the settings definitions and of the page "Settings" (#250).
import { DEFAULTS, type Settings } from "../src/settings";
import { makeNoteFormat } from "../src/noteFormat";
import type { SettingsStore } from "../src/settingsStore";
import type { TimerVolume } from "../src/timerSound";

export interface FakeStore extends SettingsStore {
  secrets: Map<string, string>;
  saves: Partial<Settings>[];
  tested: number;
  notice: { text: string; confirmable: boolean } | null;
  confirmed: number;
}

export function fakeStore(over: Partial<Settings> = {}, ready = { claude: false, github: false }): FakeStore {
  let settings: Settings = { ...DEFAULTS, ...over };
  let volume: TimerVolume = "normal";
  let fetchAuto = false;
  const st: FakeStore = {
    secrets: new Map(),
    saves: [],
    tested: 0,
    notice: null,
    confirmed: 0,
    settings: () => settings,
    save: (patch) => {
      st.saves.push(patch);
      settings = { ...settings, ...patch };
      return Promise.resolve();
    },
    secretSaved: (id) => st.secrets.has(id),
    setSecret: (id, _name, value) => {
      if (value) st.secrets.set(id, value);
      else st.secrets.delete(id);
      return true;
    },
    volume: () => volume,
    setVolume: (v) => {
      volume = v;
    },
    fetchAuto: () => fetchAuto,
    setFetchAuto: (on) => {
      fetchAuto = on;
    },
    testSound: () => {
      st.tested++;
    },
    ready: () => ready,
    processorName: () => null,
    listPath: (kind) =>
      ({
        mealPlan: "Meal plan.md",
        storesNote: "Stores.md",
        cardsNote: "Loyalty cards.md",
        shoppingList: "Shopping list.md",
      })[kind],
    aiKeyNotice: () => st.notice,
    confirmAiKey: () => {
      st.confirmed++;
      st.notice = null;
    },
    noteLang: () => "en",
    noteFormat: () => makeNoteFormat("en", settings.fieldNames).format,
  };
  return st;
}
