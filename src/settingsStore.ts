// What the settings definitions (src/settingsSpec.ts) need from the plugin. The settings tab and the page "Settings" of the
// view both read and write through this one interface, so a value changed in one place is what the other shows. The plugin's
// implementation is src/settingsStorePlugin.ts; tests and the preview bring their own.
import type { Settings } from "./settings";
import type { ListKind } from "./listNoteResolve";
import type { NoteFormat, NoteLang } from "./noteFormat";
import type { TimerVolume } from "./timerSound";
import type { AiListApi } from "./settingsAiList";

export interface SettingsStore {
  /** The settings as they are now (read at every draw). */
  settings(): Settings;
  /** Writes these settings (data.json). */
  save(patch: Partial<Settings>): Promise<void>;
  /** A secret of the secret storage is saved. The value itself is never given out. */
  secretSaved(id: string): boolean;
  /** Saves a secret, or removes it (`""`); false: the secret storage did not take it. */
  setSecret(id: string, name: string, value: string): boolean;
  /** The timer volume is per device, not in data.json. */
  volume(): TimerVolume;
  setVolume(v: TimerVolume): void;
  testSound(): void;
  /** "Fetch prices when I open the plan" is per device (ADR 0012 "When"), not in data.json. */
  fetchAuto(): boolean;
  setFetchAuto(on: boolean): void;
  /** Which processors are set up (token and address given). */
  ready(): { claude: boolean; github: boolean };
  /** Name of the processor imports go to now; null: none. */
  processorName(): string | null;
  /** The note file in use for the shopping list, the meal plan, the Stores note or the cards note. */
  listPath(kind: ListKind): string;
  /** A warning about the saved AI key for the address now set (another address, or not confirmed yet); null: none. */
  aiKeyNotice(): { text: string; confirmable: boolean } | null;
  /** The saved AI key is confirmed for the address now set. */
  confirmAiKey(): void;
  /** The list "My AIs" (ADR 0022); unset in a store of a test or the preview without it. */
  aiList?(): AiListApi;
  noteLang(): NoteLang;
  noteFormat(): NoteFormat;
}
