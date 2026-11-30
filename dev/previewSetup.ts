// Preview of the first-start guide (#195): ?einrichtung=1 opens it (also ?einrichtung=welcome|recipes|imports|ai|first for a step),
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
    get way() {
      return st.way;
    },
    folders: () => {
      const all = [...st.folders, ...(o.existing ? extra : extra.slice(1))];
      if (!all.some((f) => f.path === st.folder)) all.push({ path: st.folder, recipes: 0, exists: false });
      return rankFolders(all, st.folder).map((c) => ({ ...c, exists: all.find((f) => f.path === c.path)!.exists }));
    },
    createOffer: () => (o.folderMissing && st.folder === "Recipes" ? "Recipes" : null),
    ai: () => ({
      preset: st.preset,
      needsKey: !["ollama", "lmstudio"].includes(st.preset),
      state: st.key === "ok" ? "ok" : "none",
      host: "",
      ready: st.key === "ok",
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
    saveAi: ({ preset, key }) => {
      if (preset !== st.preset) st.key = "none";
      st.preset = preset;
      if (key) st.key = "ok";
      again();
      return Promise.resolve();
    },
    confirmKey: () => undefined,
    testAi: async () => {
      await new Promise((r) => window.setTimeout(r, 700));
      const ok = st.key === "ok" || ["ollama", "lmstudio"].includes(st.preset);
      return { ok, kind: ok ? "ok" : "needKey", message: ok ? tr("aiTestOk") : tr("aiTestNeedKey") };
    },
    useAi: () => {
      const ready = st.key === "ok" || ["ollama", "lmstudio"].includes(st.preset);
      if (ready) st.way = "ai";
      again();
      return ready;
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
