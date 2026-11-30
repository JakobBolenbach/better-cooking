// What the host (the plugin, or the preview) gives the first-start guide (#195): the settings it shows and what it
// writes. The writing goes through the same functions as the settings tab (src/setupService.ts).
import type { ImportWay, SetupStep } from "../setup";
import type { FolderCount } from "../setupFolders";
import type { LanguageSetting, NoteLangSetting } from "../i18n";
import type { KeyUse } from "../aiKeyBinding";
import type { TestResult } from "../aiTest";

export interface FolderChoice extends FolderCount {
  /** The folder exists in the vault. */
  exists: boolean;
}

/** The own AI as the settings have it, for the AI step. */
export interface AiSummary {
  /** The id of the preset the settings show (src/aiPresets.ts `currentPreset`). */
  preset: string;
  needsKey: boolean;
  /** `none`: no key saved; `foreign`, `unconfirmed`: a key that must not go to this address yet (`host` names the address). */
  state: KeyUse["state"];
  host: string;
  /** The AI can be used now: key (if needed), model and address are there. */
  ready: boolean;
}

export interface SetupHost {
  /** The guide has not been seen yet (or only an older version): it opens by itself when the view opens. */
  due: boolean;
  /** For the preview: the step the guide opens at. */
  startStep?: SetupStep;
  /** This is not a new installation: the guide says what is already set up. */
  returning: boolean;
  language: LanguageSetting;
  noteFormat: NoteLangSetting;
  folder: string;
  /** The way the processor setting means (src/setup.ts `importWay`). */
  way: ImportWay;
  /** The folders in the order the guide shows them; asked for while the folder step is shown. */
  folders: () => FolderChoice[];
  /** The default folder `Recipes` does not exist yet, and the recipe folder is missing or another one: the guide offers to create this one. */
  createOffer: () => string | null;
  /** Asked for while the AI step is shown. */
  ai: () => AiSummary;
  setLanguage: (l: LanguageSetting) => void;
  setNoteFormat: (n: NoteLangSetting) => void;
  /** Another recipe folder, created first if `create` is set; false if that failed. */
  setFolder: (path: string, create?: boolean) => Promise<boolean>;
  /** "Without AI" was chosen over another way: write the processor "none" (nothing when it already is that way). */
  useNone: () => void;
  /** Applies the provider, the key typed in the step (stored on this device only) and, for a provider without a suggested model, the model. */
  saveAi: (draft: { preset: string; key: string; model?: string }) => Promise<void>;
  /** The saved key is confirmed for the address now in the settings. */
  confirmKey: () => void;
  /** The connection test: one tiny request, only when the user presses the button. */
  testAi: () => Promise<TestResult>;
  /** "Use this AI": writes the processor "ai" if the AI can be used; false if it cannot. */
  useAi: () => boolean;
  /** Creates the example recipe in the recipe folder and returns its path. */
  addExample: () => Promise<{ ok: true; path: string } | { ok: false; message: string }>;
  /** Opens Obsidian's settings on the Better Cooking tab. */
  openSettings: () => void;
  /** The guide was finished or left: it counts as seen. */
  seen: () => void;
}
