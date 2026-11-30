// "What can I cook?" (#198): a page of the view. The user types what is there right now; the own recipes are ranked by
// how little is missing (src/cookFromHome.ts), with what is missing and one button that puts the missing items on the
// shopping list (the recipe page's `onShop`, for the servings the recipe is written for, without what is at home).
// Nothing is stored and nothing leaves the device. Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import { useMemo, useState } from "preact/hooks";
import { cookFromHome, prepareRecipes, type CookMatch } from "../cookFromHome";
import { tr } from "../i18n";
import type { RecipeView } from "../types";
import { PageTitle } from "./pageTitle";

/** How many results the page shows; the count above them says when there are more. */
const SHOWN = 30;

/** One shopping per recipe and what was missing: new input that changes what is missing offers it again. */
const shopKey = (m: CookMatch) => `${m.path}\n${m.skip.join(",")}`;

export function CookPage(p: {
  /** The recipes to choose from: originals, no translations. */
  recipes: RecipeView[];
  onRecipe: (path: string) => void;
  onShop: (path: string, factor: number, skip: string[]) => void;
  onBack: () => void;
}) {
  const [input, setInput] = useState("");
  const [shopped, setShopped] = useState<ReadonlySet<string>>(new Set());
  const [said, setSaid] = useState("");
  const prepared = useMemo(() => prepareRecipes(p.recipes), [p.recipes]);
  const all = useMemo(() => cookFromHome(prepared, input), [prepared, input]);
  const shown = all.slice(0, SHOWN);
  const typed = input.trim().length > 0;
  const count = !typed
    ? ""
    : all.length === 0
      ? tr("cookNone")
      : all.length === 1
        ? tr("cookFoundOne")
        : all.length > SHOWN
          ? tr("cookFoundMore", { n: all.length, shown: SHOWN })
          : tr("cookFoundMany", { n: all.length });
  const shop = (m: CookMatch) => {
    if (shopped.has(shopKey(m))) return;
    p.onShop(m.path, 1, m.skip);
    setShopped((s) => new Set(s).add(shopKey(m)));
    setSaid(tr("cookShoppedSaid", { title: m.title }));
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
          aria-describedby="rz-da-hinweis"
          onInput={(e) => setInput((e.target as HTMLTextAreaElement).value)}
        />
      </label>
      <p id="rz-da-hinweis" class="rz-leise rz-da-hinweis">
        {tr("cookBasics")}
      </p>
      <p class="rz-da-zahl" role="status">
        {count}
      </p>
      <div class="rz-sr" role="status">
        {said}
      </div>
      <ul class="rz-da-liste">
        {shown.map((m, i) => {
          const done = shopped.has(shopKey(m));
          return (
            <li key={m.path} class="rz-da-karte">
              <button type="button" id={`rz-da-titel-${i}`} class="rz-da-titel" onClick={() => p.onRecipe(m.path)}>
                {m.title}
              </button>
              <span class="rz-da-stand">
                {m.need === 1 ? tr("cookHaveOne", { have: m.have }) : tr("cookHave", { have: m.have, need: m.need })}
              </span>
              <span class="rz-da-fehlt">
                {m.missing.length ? tr("cookMissing", { list: m.missing.join(", ") }) : tr("cookAll")}
              </span>
              {m.missing.length > 0 && (
                <div class="rz-da-aktion">
                  {/* One button that keeps the focus: after a tap it says that it is done. */}
                  <button
                    type="button"
                    class="rz-knopf rz-knopf-klein"
                    aria-describedby={`rz-da-titel-${i}`}
                    aria-disabled={done}
                    onClick={() => shop(m)}
                  >
                    {done ? tr("cookShopped") : tr("cookShop")}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
