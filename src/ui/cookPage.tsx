// "What can I cook?" (#198): a page of the view. The user types what is there right now; the own recipes are ranked by
// how little is missing (src/cookFromHome.ts), with what is missing and one button that puts the missing items on the
// shopping list (the recipe page's `onShop`, for the servings the recipe is written for, without what is at home).
// The user types or dictates free text (#249); what was understood is shown as chips that can be removed. With an own AI
// set up, one button, "Suggest recipes" (#593), sends the text to it on a click; the answer carries the ingredients it
// read (they replace the chips, src/ui/useCookAi.tsx) and the recipe ideas (src/ui/cookIdeas.tsx), in one request.
// The text stays the one source (#600): a chip taken away with its cross is marked as not at home (also for the AI) until
// the plugin's reading of the text names it more often than right after the cross, or its button under the chips (src/ui/cookRemoved.tsx)
// brings it back (#609); its entry also leaves the text (src/cookReading.ts); a change of the text keeps
// the ideas and carries the AI's reading over. Nothing is stored; the text leaves the device only on that click. Part of the
// UI from src/ui/App.tsx (Preact), without Obsidian.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { cookWithItems, prepareRecipes, type CookMatch } from "../cookFromHome";
import { readingKey } from "../haveCompare";
import { isFreshText, putBack, takeAway } from "../cookReading";
import { isLoose } from "../haveText";
import { tr } from "../i18n";
import type { RecipeView } from "../types";
import { Icon } from "./icons";
import { PageTitle } from "./pageTitle";
import { CookIdeas, type CookIdeasApi } from "./cookIdeas";
import { AiPicker, COOK_PICK_ID, describedBy, pickedName, pickReason, useAiPick, type AiChoiceApi } from "./aiPicker";
import { useCookAi } from "./useCookAi";
import { RemovedLine, useRemoved } from "./cookRemoved";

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
  const { removed, setRemoved, local, counts, away } = useRemoved(input);
  // One choice, one picker (one kind of action): it stands beside "Suggest recipes".
  const choice = useAiPick(p.aiChoice);
  // The names that stay away go to the AI with the text, so they stay out of the ingredients and the ideas. What stays away
  // is derived from the plugin's reading of the text each time (src/cookReading.ts), so a changed text never releases a name.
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
  const focusBack = useRef<string | null>(null);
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
  // After a name was brought back: the focus is on the cross of its chip, or on the field when no chip shows (its button is gone).
  useEffect(() => {
    const key = focusBack.current;
    if (key === null) return;
    focusBack.current = null;
    const at = items.findIndex((i) => readingKey(i) === key);
    const crosses = chipList.current?.querySelectorAll<HTMLButtonElement>("button");
    (crosses?.[at] ?? field.current)?.focus();
  }, [items, away]);
  const change = (text: string, inputType = "") => {
    // An input event without a change (the same text pasted over itself) keeps the AI's reading.
    if (text === input) return;
    setInput(text);
    ai.textChanged(text);
    // The chips taken away are forgotten when the field is emptied, and when a new text comes in (paste, drop, dictation
    // replacing, or most of the old text replaced): their baselines belong to the old text.
    if (!text.trim() || isFreshText(input, text, inputType)) setRemoved((r) => (r.size ? new Map() : r));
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
  // A name taken away comes back with its button. When the cross took its entry out and the text reads it no more, the
  // entry is put back on a line of its own (a change of the text like any other), if the reading then names it; a text that
  // still reads the name stays as it is.
  const bringBack = (key: string, name: string) => {
    if (locked()) return;
    const entry = removed.get(key)?.entry;
    const put = entry && !counts.get(key) ? putBack(input, name, entry) : null;
    focusBack.current = key;
    setRemoved((r) => {
      const next = new Map(r);
      next.delete(key);
      return next;
    });
    if (put !== null) {
      setInput(put);
      ai.textChanged(put);
    }
    const shows = put !== null || read.some((i) => readingKey(i) === key);
    setSaid(tr(shows ? "cookBroughtBack" : "cookNoLongerRemoved", { name }));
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
          onInput={(e) => change((e.target as HTMLTextAreaElement).value, (e as InputEvent).inputType)}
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
      {typed && <RemovedLine away={away} locked={ai.busy || ai.saving !== null} onBack={bringBack} />}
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
