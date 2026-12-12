// The list "My AIs" of the settings (ADR 0022 decision 3, plan step 3): one row per AI with its name, provider and model, a
// mark for the default and the state of its key on this device; Edit (the AI rows below then show that AI), Set as default,
// Remove (with a confirmation; it also removes the key on this device) and "Add an AI" (at most 5). The tab draws it here
// (`aiListRow` in src/settingsAiListTab.ts), the page "Settings" of the view with src/ui/aiList.tsx; both read `AiListApi`.
import { currentPreset, presetName } from "./aiPresets";
import type { AiService } from "./aiService";
import { tr } from "./i18n";
import { MAIN_ID, flatSetUp, splitFlat, type FlatAi } from "./aiProfiles";
import type { Settings } from "./settings";

/** One AI as the list shows it. */
export interface AiRow {
  id: string;
  label: string;
  /** Provider and model ("Google Gemini · gemini-flash"), or "Not set up yet". */
  detail: string;
  /** The state of its key on this device, as a short line; "" when nothing needs saying. */
  key: string;
  /** The key is missing or does not fit: the line is a warning. */
  keyWarn: boolean;
  /** A key is saved for this AI on this device (also an unconfirmed one or one for another address). */
  hasKey: boolean;
  isDefault: boolean;
  editing: boolean;
  /** Other AIs whose key may be copied to this one (same address origin); only while this one has no key or one for another address. */
  sources: { id: string; label: string }[];
}

export interface AiListApi {
  rows(): AiRow[];
  /** What the key field of the AI being edited offers: that AI and the AIs whose key may go to it (see `AiRow.sources`). */
  keyOffer(): { to: string; sources: { id: string; label: string }[] };
  /** The id of the AI the settings rows edit now. */
  editing(): string;
  /** The category is left: the AI rows go back to the default AI. */
  leave(): void;
  canAdd(): boolean;
  add(): Promise<unknown>;
  /** Copies an AI (and its key on this device) and chooses the copy for editing; its id, or undefined (limit, unknown id). */
  duplicate(id: string): Promise<string | undefined>;
  edit(id: string): void;
  setDefault(id: string): Promise<void>;
  /** False if the secret storage refused to remove the key (nothing else changed then). */
  remove(id: string): Promise<boolean>;
  copyKey(from: string, to: string): boolean;
}

/** The note for the first AI: its key sits in the fixed slot `better-cooking-ai-key`, which other vaults may share. */
const sharedNote = (r: Pick<AiRow, "id" | "hasKey">) =>
  r.id === MAIN_ID && r.hasKey ? ` ${tr("aiListRemoveShared")}` : "";

/**
 * The question before an AI is removed (view and tab): what goes (the AI, and its key if one is saved on this device) and,
 * for the first AI with a key, that another vault on this device may miss that key too (the secret storage may be shared).
 */
export function removeAsk(r: Pick<AiRow, "id" | "label" | "hasKey">): { text: string; confirm: string } {
  const name = { name: r.label };
  return r.hasKey
    ? { text: tr("aiListRemoveAsk", name) + sharedNote(r), confirm: tr("aiListRemoveConfirm", name) }
    : { text: tr("aiListRemoveAskNoKey", name), confirm: tr("aiListRemoveNoKey", name) };
}

/** The question before only the key of an AI is removed (the field of the key in the settings tab). */
export function removeKeyAsk(r: Pick<AiRow, "id" | "label" | "hasKey">): { text: string; confirm: string } {
  const name = { name: r.label };
  return { text: tr("aiKeyRemoveAsk", name) + sharedNote(r), confirm: tr("aiKeyRemoveConfirm", name) };
}

/** "Use the key of …" is offered only where no key is saved or the saved one is for another address: an unconfirmed key may be a good one. */
const offerable = (state: string): boolean => state === "none" || state === "foreign";

const KEY_LINE = {
  ok: "",
  free: "",
  none: "aiListNoKey",
  foreign: "aiListKeyForeign",
  unconfirmed: "aiListKeyUnconfirmed",
} as const;

/** What the list needs of the AI service (src/aiService.ts; the preview brings its own). */
export type AiListService = Pick<
  AiService,
  | "labels"
  | "defaultId"
  | "editingId"
  | "stopEditing"
  | "profiles"
  | "flat"
  | "keyState"
  | "hasKey"
  | "keySources"
  | "canAdd"
  | "add"
  | "duplicate"
  | "edit"
  | "setDefault"
  | "remove"
  | "copyKey"
>;

/**
 * The list of an AI service. `failed` tells the user that the secret storage refused a change of a key (Remove, Use the key
 * of …), which the buttons would otherwise leave unsaid.
 */
export function aiListApi(svc: AiListService, failed: (message: string) => void = () => undefined): AiListApi {
  const tell = (done: boolean, key: "aiListRemoveFailed" | "setSecretFailed") => {
    if (!done) failed(tr(key, { name: tr("setAiKey") }));
    return done;
  };
  const sourcesOf = (id: string) => {
    const labels = svc.labels();
    return svc.keySources(id).map((from) => ({ id: from, label: labels.get(from) ?? from }));
  };
  return {
    rows: () => {
      const labels = svc.labels();
      const def = svc.defaultId();
      const editing = svc.editingId();
      return svc.profiles().map((x) => {
        const f = svc.flat(x.id);
        const setUp = flatSetUp(f);
        const state = setUp ? svc.keyState(x.id) : "ok";
        const line = KEY_LINE[state];
        return {
          id: x.id,
          label: labels.get(x.id) ?? x.id,
          detail: setUp ? [presetName(currentPreset(f)), x.model].filter(Boolean).join(" · ") : tr("aiListNotSetUp"),
          key: line ? tr(line) : "",
          keyWarn: !!line,
          hasKey: svc.hasKey(x.id),
          isDefault: x.id === def,
          editing: x.id === editing,
          sources: setUp && offerable(state) ? sourcesOf(x.id) : [],
        };
      });
    },
    keyOffer: () => {
      const to = svc.editingId();
      return { to, sources: offerable(svc.keyState(to)) ? sourcesOf(to) : [] };
    },
    editing: () => svc.editingId(),
    leave: () => svc.stopEditing(),
    canAdd: () => svc.canAdd(),
    add: () => svc.add(),
    duplicate: async (id) => {
      const done = await svc.duplicate(id);
      // A refused key adds no AI at all: that is told, nothing half-made stays.
      if (done.keyRefused) tell(false, "setSecretFailed");
      return done.id;
    },
    edit: (id) => svc.edit(id),
    setDefault: (id) => svc.setDefault(id),
    remove: async (id) => tell(await svc.remove(id), "aiListRemoveFailed"),
    copyKey: (from, to) => tell(svc.copyKey(from, to), "setSecretFailed"),
  };
}

/**
 * The settings as the AI rows see them (plan step 3): the values of the AI selected in the list in the flat keys, and a save
 * that sends a change of them to that AI and the rest to the settings. The plugin's store and the preview use it.
 */
export function editedAiSettings(
  settings: () => Settings,
  save: (patch: Partial<Settings>) => Promise<void>,
  ai: { editingId(): string; flat(id: string): FlatAi; saveFlat(id: string, change: Partial<FlatAi>): Promise<void> },
) {
  return {
    settings: (): Settings => ({ ...settings(), ...ai.flat(ai.editingId()) }),
    save: async (patch: Partial<Settings>) => {
      const { flat, rest } = splitFlat(patch);
      if (Object.keys(flat).length) await ai.saveFlat(ai.editingId(), flat);
      if (Object.keys(rest).length || !Object.keys(flat).length) await save(rest);
    },
  };
}
