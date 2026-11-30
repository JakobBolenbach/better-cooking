// "What can I cook?" (#198): a page of the view. The user types what is there right now; the own recipes are ranked by
// how much of them is at home (src/cookFromHome.ts), with what is missing and one button that puts the missing items on
// the shopping list (the recipe page's `onShop`, which skips what is at home). Nothing is stored and nothing leaves the
// device. Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import { useMemo, useState } from "preact/hooks";
import { cookFromHome, prepareRecipes, type CookMatch } from "../cookFromHome";
import { tr } from "../i18n";
import type { RecipeView } from "../types";
import { PageTitle } from "./pageTitle";

export function CookPage(p: {
  /** The recipes to choose from: originals, no translations. */
  recipes: RecipeView[];
  onRecipe: (path: string) => void;
  onShop: (path: string, factor: number, skip: string[]) => void;
  onBack: () => void;
}) {
  const [input, setInput] = useState("");
  const [shopped, setShopped] = useState<ReadonlySet<string>>(new Set());
  const prepared = useMemo(() => prepareRecipes(p.recipes), [p.recipes]);
  const matches = useMemo(() => cookFromHome(prepared, input), [prepared, input]);
  const typed = input.trim().length > 0;
  const shop = (m: CookMatch) => {
    p.onShop(m.path, 1, m.skip);
    setShopped(new Set([...shopped, m.path]));
  };
  return (
    <div class="rz-uebersicht rz-da">
      <PageTitle title={tr("pageCook")} onBack={p.onBack} />
      <p class="rz-da-intro">{tr("cookIntro")}</p>
      <label class="rz-feld rz-da-feld">
        <span class="rz-feld-name">{tr("cookField")}</span>
        <textarea
          rows={2}
          value={input}
          placeholder={tr("cookPlaceholder")}
          onInput={(e) => setInput((e.target as HTMLTextAreaElement).value)}
        />
        <span class="rz-leise">{tr("cookBasics")}</span>
      </label>
      <p class="rz-da-zahl" role="status" aria-live="polite">
        {!typed
          ? ""
          : matches.length === 0
            ? tr("cookNone")
            : matches.length === 1
              ? tr("cookFoundOne")
              : tr("cookFoundMany", { n: matches.length })}
      </p>
      <ul class="rz-da-liste">
        {matches.map((m) => (
          <li key={m.path} class="rz-da-karte">
            <button type="button" class="rz-da-titel" onClick={() => p.onRecipe(m.path)}>
              {m.title}
            </button>
            <span class="rz-da-stand">{tr("cookHave", { have: m.have, need: m.need })}</span>
            <span class="rz-da-fehlt">
              {m.missing.length ? tr("cookMissing", { list: m.missing.join(", ") }) : tr("cookAll")}
            </span>
            {m.missing.length > 0 &&
              (shopped.has(m.path) ? (
                <span class="rz-da-erledigt">{tr("cookShopped")}</span>
              ) : (
                <div>
                  <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => shop(m)}>
                    {tr("cookShop")}
                  </button>
                </div>
              ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
