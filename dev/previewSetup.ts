// Preview of the first-start guide (#195): ?einrichtung=1 opens it (also ?einrichtung=welcome|recipes|imports|ai|first for a step; ?einrichtung=aendern the page "Setup" of #219, one step at a time),
// &bestehend=1 pretends an existing user (a processor, an AI key, recipes in a folder), &ordnerfehlt=1 a recipe folder that
// does not exist yet. Writes nothing; the example recipe is added to the notes of the preview, so it can be opened.
import { exampleRecipe } from "../src/exampleRecipe";
import { language, setLanguage, tr } from "../src/i18n";
import { makeNoteFormat, type NoteLang } from "../src/noteFormat";
import { todayIso } from "../src/parse";
import { recipeNote } from "../src/recipeNote";
import { rankFolders } from "../src/setupFolders";
import { stepsFor, type ImportWay, type SetupStep } from "../src/setup";
import type { SetupHost } from "../src/ui/setupHost";
import { toast } from "./previewToast";

const LOCAL = ["ollama", "lmstudio"];

export function previewSetup(o: {
  mode: string | null;
  existing: boolean;
  folderMissing: boolean;
  texts: Map<string, string>;
  noteLang: NoteLang;
  recipes: () => number;
  render: () => void;
}): SetupHost | undefined {
  if (!o.mode) return undefined;
  const step: SetupStep | undefined = stepsFor("ai").find((s) => s === o.mode);
  const st = {
    due: true,
    language: "auto" as "auto" | "de" | "en",
    noteFormat: "ui" as "ui" | "de" | "en",
    folder: "Recipes",
    way: (o.existing ? "processor" : "none") as ImportWay,
    preset: o.existing ? "openai" : "anthropic",
    key: o.existing ? "ok" : "none",
    folders: o.folderMissing ? [] : [{ path: "Recipes", recipes: o.recipes(), exists: true }],
  };
  const extra = [
    { path: "Kochen", recipes: 34, exists: true },
    { path: "Notes", recipes: 0, exists: true },
    { path: "Projects/Archive", recipes: 2, exists: true },
  ];
  const again = () => o.render();
  const host: SetupHost = {
    get due() {
      return st.due;
    },
    returning: o.existing,
    startStep: step,
    get language() {
      return st.language;
    },
    get noteFormat() {
      return st.noteFormat;
    },
    get folder() {
      return st.folder;
    },
    get folderExists() {
      return [...st.folders, ...extra].some((f) => f.path === st.folder);
    },
    get way() {
      return st.way;
    },
    folders: () => {
      const all = [...st.folders, ...(o.existing ? extra : extra.slice(1))];
      if (!all.some((f) => f.path === st.folder)) all.push({ path: st.folder, recipes: 0, exists: false });
      return rankFolders(all, st.folder).map((c) => ({ ...c, exists: all.find((f) => f.path === c.path)!.exists }));
    },
    createOffer: (total) => (o.folderMissing && st.folder === "Recipes" && total >= 0 ? "Recipes" : null),
    ai: (preset) => ({
      preset: preset ?? st.preset,
      needsKey: !LOCAL.includes(preset ?? st.preset),
      state: st.key === "ok" && (preset ?? st.preset) === st.preset ? "ok" : "none",
      host: "",
      ready: st.key === "ok",
      model: "",
    }),
    setLanguage: (l) => {
      st.language = l;
      setLanguage(l === "auto" ? "de" : l);
      again();
    },
    setNoteFormat: (n) => {
      st.noteFormat = n;
      again();
    },
    setFolder: (path, create) => {
      st.folder = path;
      if (create) st.folders = [{ path, recipes: 0, exists: true }];
      again();
      return Promise.resolve(true);
    },
    useNone: () => {
      st.way = "none";
      again();
    },
    confirmKey: () => undefined,
    testAi: async (draft) => {
      await new Promise((r) => window.setTimeout(r, 700));
      const ok = !!draft.key || (draft.preset === st.preset && st.key === "ok") || LOCAL.includes(draft.preset);
      return { ok, kind: ok ? "ok" : "needKey", message: ok ? tr("aiTestOk") : tr("aiTestNeedKey") };
    },
    useAi: (draft, o) => {
      const ok = !!draft.key || (draft.preset === st.preset && st.key === "ok") || LOCAL.includes(draft.preset);
      if (ok) {
        st.preset = draft.preset;
        st.key = draft.key ? "ok" : st.key;
        if (!o?.keepWay) st.way = "ai";
        again();
      }
      return Promise.resolve(ok);
    },
    addExample: () => {
      const recipe = exampleRecipe(o.noteLang);
      const path = `Recipes/${recipe.title}.md`;
      o.texts.set(path, recipeNote(recipe, { today: todayIso(), format: makeNoteFormat(o.noteLang).format }));
      toast(tr("setupExampleAdded", { title: recipe.title }));
      return Promise.resolve({ ok: true as const, path });
    },
    openSettings: () => toast(`Settings (${language()})`),
    seen: () => {
      if (!st.due) return;
      st.due = false;
      toast("setup seen");
    },
  };
  return host;
}
