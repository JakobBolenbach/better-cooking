// "What can I cook?" (#198): a page of the view. The user types what is there right now; the own recipes are ranked by
// how little is missing (src/cookFromHome.ts), with what is missing and one button that puts the missing items on the
// shopping list (the recipe page's `onShop`, for the servings the recipe is written for, without what is at home).
// The user types or dictates free text (#249); what was understood is shown as chips that can be removed. With an own AI
// set up, "Read with my AI" sends the text to it on a click and its list replaces the chips (src/haveAi.ts), and
// "Ideas from your AI" (src/ui/cookIdeas.tsx) asks it for recipe ideas for the chips, also on a click. Nothing is
// stored; the text leaves the device only on that click. Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { cookWithItems, prepareRecipes, type CookMatch } from "../cookFromHome";
import { compareReadings, isWeakReading, readingKey, readingLine } from "../haveCompare";
import { haveItems, isLoose } from "../haveText";
import { tr } from "../i18n";
import type { RecipeView } from "../types";
import { Icon } from "./icons";
import { PageTitle } from "./pageTitle";
import { CookIdeas, type CookIdeasApi } from "./cookIdeas";

/** How many results the page shows; the count above them says when there are more. */
const SHOWN = 30;

/** One shopping per recipe and what was missing: new input that changes what is missing offers it again. */
const shopKey = (m: CookMatch) => `${m.path}\n${m.skip.join(",")}`;

/** The own AI reads a text: the ingredients on hand, or a message in the UI language. */
export type CookRead = (text: string) => Promise<{ ok: true; items: string[] } | { ok: false; message: string }>;

export function CookPage(p: {
  /** The recipes to choose from: originals, no translations. */
  recipes: RecipeView[];
  onRecipe: (path: string) => void;
  onShop: (path: string, factor: number, skip: string[]) => void;
  /** Reads the text with the own AI; unset without one (then there is no button). */
  read?: CookRead;
  /** The ideas of the own AI below the results; unset without one (then there is no section). */
  ideas?: CookIdeasApi;
  onBack: () => void;
}) {
  const [input, setInput] = useState("");
  const [shopped, setShopped] = useState<ReadonlySet<string>>(new Set());
  const [said, setSaid] = useState("");
  // What the AI read (replaces the reading of the text until the text changes) and the chips the user took away.
  const [aiItems, setAiItems] = useState<string[] | null>(null);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  // The visible line under the button: what the AI read differently, or why nothing happened (also for screen readers).
  const [aiNote, setAiNote] = useState("");
  // The keys of the chips the AI added to the plugin's reading, to mark them.
  const [aiAdded, setAiAdded] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The text as it is now, for an answer that arrives later; and where the focus goes after a chip was taken away.
  const current = useRef(input);
  current.current = input;
  const field = useRef<HTMLTextAreaElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const chipList = useRef<HTMLUListElement>(null);
  const focusChip = useRef<number | null>(null);
  const prepared = useMemo(() => prepareRecipes(p.recipes), [p.recipes]);
  const local = useMemo(() => haveItems(input), [input]);
  const read = aiItems ?? local;
  // The button is the main one only where the plugin's own reading looks weak; otherwise a quiet link.
  const weak = isWeakReading(input, local);
  const items = useMemo(() => read.filter((i) => !removed.has(i.toLowerCase())), [read, removed]);
  // Words typed without a separator are also tried one by one (only for the reading of the text, never for the AI's list).
  const loose = !aiItems && removed.size === 0 && isLoose(input, read);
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
    setAiNote(aiItems ? tr("cookAiReset") : "");
    setAiItems(null);
    setError("");
  };
  // A chip taken away is forgotten once its word is no longer in the reading.
  useEffect(() => {
    const now = new Set(read.map((i) => i.toLowerCase()));
    setRemoved((r) =>
      r.size === 0 || [...r].every((k) => now.has(k)) ? r : new Set([...r].filter((k) => now.has(k))),
    );
  }, [read]);
  const remove = (item: string, index: number) => {
    focusChip.current = index;
    setRemoved((r) => new Set(r).add(item.toLowerCase()));
    setSaid(tr("cookRemoved", { name: item }));
  };
  // The section of ideas lies below up to 30 cards: a link by the count takes the focus there (phone first).
  const jumpToIdeas = () => {
    const title = page.current?.querySelector<HTMLElement>("#rz-da-ideen-titel");
    title?.scrollIntoView({ block: "start" });
    title?.focus();
  };
  const readWithAi = async () => {
    if (!p.read || busy) return;
    if (!typed) {
      setAiNote(tr("cookAiEmpty"));
      return;
    }
    setBusy(true);
    setAiNote("");
    setError("");
    const asked = input;
    const r = await p.read(asked).catch(() => ({ ok: false as const, message: tr("cookAiFailed") }));
    setBusy(false);
    // The text changed while the AI was reading: its answer belongs to the old text.
    if (asked !== current.current) {
      setAiNote(tr("cookAiStale"));
      return;
    }
    if (r.ok) {
      const diff = compareReadings(haveItems(asked), r.items);
      setAiItems(r.items);
      setAiAdded(new Set(diff.added.map(readingKey)));
      setRemoved(new Set());
      setAiNote(readingLine(diff));
    } else setError(r.message);
  };
  return (
    <div class="rz-uebersicht rz-da" ref={page}>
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
            {aiItems ? tr("cookUnderstoodAi") : tr("cookUnderstood")}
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
                  <button type="button" aria-label={tr("cookRemove", { name: i })} onClick={() => remove(i, n)}>
                    <Icon n="x" large={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {p.read && (
        <div class="rz-da-ki">
          <button
            type="button"
            class={weak && !aiItems ? "rz-knopf rz-knopf-haupt rz-knopf-klein" : "rz-link"}
            aria-disabled={busy}
            aria-describedby="rz-da-ki-hinweis"
            onClick={() => void readWithAi()}
          >
            {busy ? tr("cookAiReading") : tr("cookAiRead")}
          </button>
          <span id="rz-da-ki-hinweis" class="rz-leise">
            {tr("cookAiNote")}
          </span>
        </div>
      )}
      {p.read && (
        <p class="rz-da-ki-ergebnis" role="status">
          {aiNote}
        </p>
      )}
      {error && (
        <p class="rz-da-fehler" role="alert">
          {error}
        </p>
      )}
      <p class="rz-da-zahl" role="status">
        {count}
      </p>
      {p.ideas && typed && (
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
      {p.ideas && <CookIdeas api={p.ideas} items={items} onOpen={p.onRecipe} say={setSaid} />}
    </div>
  );
}
