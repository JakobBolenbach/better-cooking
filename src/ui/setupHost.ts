// What the host (the plugin, or the preview) gives the first-start guide (#195): the settings it shows and what it
// writes. The writing goes through the same functions as the settings tab (src/setupService.ts).
import type { AiDraft, ImportWay, SetupStep } from "../setup";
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
  /** The model that is set (may be empty). */
  model: string;
  /** Other AIs of the same address origin that have a key on this device ("Use the key of …"); unset: none. */
  sources?: { id: string; label: string }[];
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
  /** The recipe folder of the settings exists in the vault. */
  folderExists: boolean;
  /** The way the processor setting means (src/setup.ts `importWay`). */
  way: ImportWay;
  /** The folders in the order the guide shows them; asked for while the folder step is shown. */
  folders: () => FolderChoice[];
  /**
   * A folder the guide offers to create and use: the folder of the settings when it does not exist, else the default
   * `Recipes` when the folder of the settings holds no recipes (`total`) and the default does not exist. Null: no offer.
   */
  createOffer: (total: number) => string | null;
  /**
   * Asked for while the AI step is shown. Without `preset` the AI as the settings have it; with one the key state and whether
   * a key is needed for that provider (a saved key counts only for the address it is bound to).
   */
  ai: (preset?: string) => AiSummary;
  /**
   * The whole guide opens (not a single step of "Setup"): it sets up the default AI, so an AI chosen in the list "My AIs"
   * is no longer the one edited (ADR 0022 plan step 3).
   */
  wholeGuide?: () => void;
  setLanguage: (l: LanguageSetting) => void;
  setNoteFormat: (n: NoteLangSetting) => void;
  /** Another recipe folder, created first if `create` is set; false if that failed. */
  setFolder: (path: string, create?: boolean) => Promise<boolean>;
  /** "Without AI" was chosen over another way: write the processor "none" (nothing when it already is that way). */
  useNone: () => void;
  /** The saved key is confirmed for the address now in the settings. */
  confirmKey: () => void;
  /**
   * "Use the key of {AI}": writes the provider and model of the draft to the AI being set up, copies the key of AI `from` into
   * its own slot and binds it; false if that was not allowed or the secret storage refused. Nothing else is written.
   */
  useKeyOf?: (from: string, draft: AiDraft) => Promise<boolean>;
  /** The connection test for what the draft stands for: one tiny request to its address, only on the button, nothing is saved. */
  testAi: (draft: AiDraft) => Promise<TestResult>;
  /**
   * "Use this AI": saves provider, model and key and makes the own AI the way of importing, but only when it can be used
   * (a model, and a key typed or saved for that address unless none is needed). False: nothing was written.
   * `keepWay` (the step opened alone from "Change AI", #219): the way of importing is not touched.
   */
  useAi: (draft: AiDraft, o?: { keepWay?: boolean }) => Promise<boolean>;
  /** Creates the example recipe in the recipe folder and returns its path. */
  addExample: () => Promise<{ ok: true; path: string } | { ok: false; message: string }>;
  /** The guide was finished or left: it counts as seen. */
  seen: () => void;
}
