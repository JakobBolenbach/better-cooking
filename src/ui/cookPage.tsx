// "What can I cook?" (#198): a page of the view. The user types what is there right now; the own recipes are ranked by
// how little is missing (src/cookFromHome.ts), with what is missing and one button that puts the missing items on the
// shopping list (the recipe page's `onShop`, for the servings the recipe is written for, without what is at home).
// The user types or dictates free text (#249); what was understood is shown as chips that can be removed. With an own AI
// set up, one button, "Suggest recipes" (#593), sends the text to it on a click; the answer carries the ingredients it
// read (they replace the chips, src/ui/useCookAi.tsx) and the recipe ideas (src/ui/cookIdeas.tsx), in one request.
// The text stays the one source (#600): a chip taken away with its cross is marked as not at home (also for the AI) until
// the text mentions its name more often than after the cross (#609) or its button under the chips brings it back; its entry also
// leaves the text (src/cookReading.ts); a change of the text keeps
// the ideas and carries the AI's reading over. Nothing is stored; the text leaves the device only on that click. Part of the
// UI from src/ui/App.tsx (Preact), without Obsidian.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { cookWithItems, prepareRecipes, type CookMatch } from "../cookFromHome";
import { readingKey } from "../haveCompare";
import { activeRemoved, lowerBases, takeAway, type RemovedMap } from "../cookReading";
import { haveItems, isLoose } from "../haveText";
import { tr } from "../i18n";
import type { RecipeView } from "../types";
import { Icon } from "./icons";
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
  // The chips the user took away; what the AI read is in `ai`.
  const [removed, setRemoved] = useState<RemovedMap>(new Map());
  // One choice, one picker (one kind of action): it stands beside "Suggest recipes".
  const choice = useAiPick(p.aiChoice);
  const local = useMemo(() => haveItems(input), [input]);
  // The chips the user took away go to the AI with the text, so they stay away from the ingredients and the ideas.
  // What stays away now: derived from the text each time, so a half typed or typed and deleted name changes nothing for good.
  const away = useMemo(() => activeRemoved(removed, input), [removed, input]);
  const ai = useCookAi({
    suggest: p.ideas?.suggest,
    input,
    local,
    aiId: choice.now,
    removed: () => [...away.values()],
    say: setSaid,
  });
  const { aiItems, aiAdded } = ai;
  // Where the focus goes after a chip was taken away.
  const field = useRef<HTMLTextAreaElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const chipList = useRef<HTMLUListElement>(null);
  const focusChip = useRef<number | null>(null);
  const prepared = useMemo(() => prepareRecipes(p.recipes), [p.recipes]);
  const read = aiItems ?? local;
  const items = useMemo(() => read.filter((i) => !away.has(readingKey(i))), [read, away]);
  // Words typed without a separator are also tried one by one (only for the reading of the text, never for the AI's list).
  const loose = !aiItems && away.size === 0 && isLoose(input, read);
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
  // After a chip went: the focus is on the cross of the next chip, or on the field when it was the last one.
  useEffect(() => {
    const at = focusChip.current;
    if (at === null) return;
    focusChip.current = null;
    const crosses = chipList.current?.querySelectorAll<HTMLButtonElement>("button");
    (crosses?.[at] ?? field.current)?.focus();
  }, [items]);
  const change = (text: string) => {
    // An input event without a change (the same text pasted over itself) keeps the AI's reading.
    if (text === input) return;
    setInput(text);
    ai.textChanged(text);
    // The chips taken away are forgotten when the field is emptied; else a name the text mentions less often than at the
    // cross has a lower baseline, so typing it again brings it back (#609).
    setRemoved((r) => (!text.trim() ? (r.size ? new Map() : r) : lowerBases(r, text)));
  };
  // A cross changes the text, which would close an open question or lose a paid answer: not while an action runs.
  const locked = () => ai.busy || ai.saving !== null || ai.lock.current;
  const remove = (item: string, index: number) => {
    // A paid answer is not thrown away by a cross; the text is the one source, so its entry goes too.
    if (locked()) return;
    focusChip.current = index;
    const gone = takeAway(input, removed, item);
    setRemoved(gone.removed);
    if (gone.text !== input) {
      setInput(gone.text);
      ai.textTakenOut(gone.text, readingKey(item));
    }
    setSaid(tr("cookRemoved", { name: item }));
  };
  // A name taken away comes back with its button; the text is not changed.
  const bringBack = (key: string, name: string) => {
    if (locked()) return;
    setRemoved((r) => {
      const next = new Map(r);
      next.delete(key);
      return next;
    });
    setSaid(tr("cookBroughtBack", { name }));
  };
  // The section of ideas lies below up to 30 cards: a link by the count takes the focus there (phone first); without a card in between it would only repeat the heading, so it is not shown then.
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
          ref={field}
          onInput={(e) => change((e.target as HTMLTextAreaElement).value)}
        />
      </label>
      <p id="rz-da-hinweis" class="rz-leise rz-da-hinweis">
        {tr("cookBasics")}
      </p>
      {typed && (
        <div class="rz-da-verstanden">
          <span id="rz-da-verstanden" class="rz-da-verstanden-name">
            {aiItems && !ai.changed ? tr("cookUnderstoodAi") : tr("cookUnderstood")}
          </span>
          {items.length === 0 ? (
            <span class="rz-leise">{tr("cookUnderstoodNone")}</span>
          ) : (
            <ul class="rz-da-chips" ref={chipList} aria-labelledby="rz-da-verstanden">
              {items.map((i, n) => (
                <li key={i} class={aiItems && aiAdded.has(readingKey(i)) ? "rz-da-chip rz-da-chip-ki" : "rz-da-chip"}>
                  <span>{i}</span>
                  {aiItems && aiAdded.has(readingKey(i)) && (
                    <span class="rz-da-chip-marke" title={tr("cookAiMarkTitle")}>
                      {tr("cookAiMark")}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label={tr("cookRemove", { name: i })}
                    aria-disabled={ai.busy || ai.saving !== null}
                    onClick={() => remove(i, n)}
                  >
                    <Icon n="x" large={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {typed && away.size > 0 && (
        <div class="rz-da-entfernt rz-leise">
          <span id="rz-da-entfernt">{tr("cookRemovedList")}</span>
          <ul class="rz-da-entfernt-liste" aria-labelledby="rz-da-entfernt">
            {[...away].map(([key, name]) => (
              <li key={key}>
                <button
                  type="button"
                  class="rz-link"
                  aria-label={tr("cookBringBack", { name })}
                  aria-disabled={ai.busy || ai.saving !== null}
                  onClick={() => bringBack(key, name)}
                >
                  {name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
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
        <p class="rz-da-ki-ergebnis" role="status">
          {ai.note}
        </p>
      )}
      {ai.error && (
        <p class="rz-da-fehler" role="alert">
          {ai.error}
        </p>
      )}
      <p class="rz-da-zahl" role="status">
        {count}
      </p>
      {p.ideas && ai.ideas.length > 0 && shown.length > 0 && (
        <button type="button" class="rz-link rz-da-sprung" onClick={jumpToIdeas}>
          {tr("cookIdeasJump")}
        </button>
      )}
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
        <CookIdeas api={p.ideas} ai={ai} choice={choice} text={input} items={items} onOpen={p.onRecipe} say={setSaid} />
      )}
    </div>
  );
}
