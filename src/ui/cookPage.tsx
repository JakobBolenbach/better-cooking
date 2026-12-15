// "What can I cook?" (#198): a page of the view. The user types what is there right now; the own recipes are ranked by
// how little is missing (src/cookFromHome.ts), with what is missing and one button that puts the missing items on the
// shopping list (the recipe page's `onShop`, for the servings the recipe is written for, without what is at home).
// The user types or dictates free text (#249); the recipes are matched against the plugin's reading of that text, which is
// not shown (#624). With an own AI set up, one button, "Suggest recipes" (#593), sends the text to it on a click and shows
// the recipe ideas of the answer (src/ui/useCookAi.tsx, src/ui/cookIdeas.tsx); a change of the text keeps the ideas. Nothing
// is stored; the text leaves the device only on that click. Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import { useMemo, useRef, useState } from "preact/hooks";
import { cookWithItems, prepareRecipes, type CookMatch } from "../cookFromHome";
import { haveItems, isLoose } from "../haveText";
import { tr } from "../i18n";
import type { RecipeView } from "../types";
import { PageTitle } from "./pageTitle";
import { CookIdeas, type CookIdeasApi } from "./cookIdeas";
import { AiPicker, COOK_PICK_ID, describedBy, pickedName, pickReason, useAiPick, type AiChoiceApi } from "./aiPicker";
import { useCookAi } from "./useCookAi";

/** How many results the page shows; the count above them says when there are more. */
const SHOWN = 30;

/** One shopping per recipe and what was missing: new input that changes what is missing offers it again. */
const shopKey = (m: CookMatch) => `${m.path}\n${m.skip.join(",")}`;

export function CookPage(p: {
  /** The recipes to choose from: originals, no translations. */
  recipes: RecipeView[];
  onRecipe: (path: string) => void;
  onShop: (path: string, factor: number, skip: string[]) => void;
  /** The own AI's requests ("Suggest recipes", saving an idea); unset without one (then there is no button and no section). */
  ideas?: CookIdeasApi;
  /** The choice of the AI for the one action (ADR 0022); unset without a plugin. */
  aiChoice?: AiChoiceApi;
  onBack: () => void;
}) {
  const [input, setInput] = useState("");
  const [shopped, setShopped] = useState<ReadonlySet<string>>(new Set());
  const [said, setSaid] = useState("");
  // One choice, one picker (one kind of action): it stands beside "Suggest recipes".
  const choice = useAiPick(p.aiChoice);
  const ai = useCookAi({ suggest: p.ideas?.suggest, input, aiId: choice.now, say: setSaid });
  const page = useRef<HTMLDivElement>(null);
  const prepared = useMemo(() => prepareRecipes(p.recipes), [p.recipes]);
  const items = useMemo(() => haveItems(input), [input]);
  // Words typed without a separator are also tried one by one.
  const loose = isLoose(input, items);
  const all = useMemo(() => cookWithItems(prepared, items, loose), [prepared, items, loose]);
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
  const change = (text: string) => {
    // An input event without a change (the same text pasted over itself) keeps the answer.
    if (text === input) return;
    setInput(text);
    ai.textChanged(text);
  };
  // The section of ideas lies below up to 30 cards: a link beside the AI status line takes the focus there (phone first); without a card in between it would only repeat the heading, so it is not shown then. The sentence and the link are siblings of the live region (the screen-reader-only region already announces the ideas), so nothing is announced twice.
  const jumpToIdeas = () => {
    const title = page.current?.querySelector<HTMLElement>("#rz-da-ideen-titel");
    title?.scrollIntoView({ block: "start" });
    title?.focus();
  };
  return (
    <div class="rz-uebersicht rz-seite-schmal rz-da" ref={page}>
      <PageTitle title={tr("pageCook")} onBack={p.onBack} />
      <p class="rz-da-intro">{tr("cookIntro")}</p>
      <label class="rz-feld rz-da-feld">
        <span class="rz-feld-name">{tr("cookField")}</span>
        <textarea
          rows={5}
          value={input}
          placeholder={tr("cookPlaceholder")}
          aria-describedby="rz-da-hinweis"
          autocomplete="off"
          onInput={(e) => change((e.target as HTMLTextAreaElement).value)}
        />
      </label>
      <p id="rz-da-hinweis" class="rz-leise rz-da-hinweis">
        {tr("cookBasics")}
      </p>
      {p.ideas && (
        <div class="rz-da-ki">
          <AiPicker pick={choice.pick} choose={choice.choose} id={COOK_PICK_ID} name={tr("aiPickCook")} />
          <button
            type="button"
            class="rz-knopf rz-knopf-klein"
            aria-disabled={ai.busy || ai.saving !== null}
            aria-describedby={describedBy("rz-da-ki-hinweis", pickReason(choice.pick, COOK_PICK_ID))}
            onClick={() => void ai.ask()}
          >
            {ai.busy
              ? tr("cookIdeasAsking")
              : ai.ideas.length && !ai.changed
                ? tr("cookIdeasMore")
                : tr("cookIdeasAsk")}
          </button>
          <span id="rz-da-ki-hinweis" class="rz-leise">
            {pickedName(choice.pick)
              ? tr("cookAiNoteChosen", { name: pickedName(choice.pick) ?? "" })
              : tr("cookAiNote")}
          </span>
        </div>
      )}
      {p.ideas && (
        <div class="rz-da-ki-zeile">
          <p class="rz-da-ki-ergebnis" role="status">
            {ai.note}
          </p>
          {ai.ideas.length > 0 && shown.length > 0 && (
            <>
              <span class="rz-leise rz-da-unten">
                {tr(ai.ideas.length === 1 ? "cookIdeasBelowOne" : "cookIdeasBelow", { n: ai.ideas.length })}
              </span>
              <button type="button" class="rz-link rz-da-sprung" onClick={jumpToIdeas}>
                {tr("cookIdeasJump")}
              </button>
            </>
          )}
        </div>
      )}
      {ai.error && (
        <p class="rz-da-fehler" role="alert">
          {ai.error}
        </p>
      )}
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
      {p.ideas && ai.ideas.length > 0 && (
        <CookIdeas
          api={p.ideas}
          ai={ai}
          choice={choice}
          text={input}
          items={ai.changed || ai.aiItems.length === 0 ? items : ai.aiItems}
          onOpen={p.onRecipe}
          say={setSaid}
        />
      )}
    </div>
  );
}
