// "What can I cook?": the one AI action of the page (#593), "Suggest recipes": the state of its answer and the request on
// a click. The answer holds recipe ideas. When the text changes afterwards (#600) the ideas stay, a quiet line says that
// the AI has not read the change, and only the next click asks again and replaces the ideas. The page (src/ui/cookPage.tsx)
// keeps the text and draws the button; the ideas are drawn by src/ui/cookIdeas.tsx.
import { useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import type { Idea } from "../suggestAi";

/** The own AI reads the text and suggests ideas: three ideas, or a message in the UI language. `aiId`: the AI the user chose. */
export type CookAsk = (
  text: string,
  given: string[],
  aiId: string | undefined,
) => Promise<{ ok: true; items: string[]; ideas: Idea[] } | { ok: false; message: string }>;

export interface CookAiState {
  /** The text changed since the AI read it: the next click on the button asks again and replaces the ideas. */
  changed: boolean;
  /** The ingredients the AI read in its last answer, never shown as a list: only the idea cards are checked against them. Empty without an answer; "More suggestions" adds to it, a new answer after a change of the text replaces it. */
  aiItems: string[];
  /** The ideas given so far ("More suggestions" adds to them; after a change of the text the next answer replaces them). */
  ideas: Idea[];
  /** The visible line under the button: why nothing happened or that the text changed (also for screen readers). */
  note: string;
  error: string;
  /** The request runs. */
  busy: boolean;
  /** A recipe is being saved (src/ui/cookIdeas.tsx); the two actions do not run at the same time. */
  saving: number | null;
  setSaving: (n: number | null) => void;
  /** Set from a click until the request is over, also in the time before the next render; one action at a time. */
  lock: { current: boolean };
  /** To call when the text changed by typing (a different text, not the same one again). */
  textChanged: (text: string) => void;
  ask: () => Promise<void>;
}

/**
 * The state of the AI's answer for the text `input`. `aiId`: the AI chosen right now, read at the click, so a choice
 * counts only when the action starts (null: the choice shown was stale, nothing is sent).
 */
export function useCookAi(p: {
  suggest: CookAsk | undefined;
  input: string;
  aiId: () => string | undefined | null;
  /** Announces a result for screen readers. */
  say: (text: string) => void;
}): CookAiState {
  // The text the ideas belong to; null without an answer.
  const [asked, setAsked] = useState<string | null>(null);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [aiItems, setAiItems] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState<number | null>(null);
  const lock = useRef(false);
  // The text as it is now, for an answer that arrives later.
  const current = useRef(p.input);
  current.current = p.input;
  const typed = p.input.trim().length > 0;
  const changed = asked !== null && asked !== p.input;
  const textChanged = (text: string) => {
    if (!text.trim()) {
      // An empty field resets everything.
      setAsked(null);
      setIdeas([]);
      setAiItems([]);
      setNote("");
    } else if (asked !== null) {
      // The note stays until something new happens (a click, an empty field), so it can be read while typing goes on.
      setNote(text === asked ? "" : tr("cookAiChanged", { button: tr("cookIdeasAsk") }));
    } else setNote((n) => (n === tr("cookAiEmpty") ? "" : n));
    setError("");
  };
  const ask = async () => {
    if (!p.suggest || lock.current) return;
    if (!typed) {
      setNote(tr("cookAiEmpty"));
      return;
    }
    const aiNow = p.aiId();
    if (aiNow === null) return;
    const text = p.input;
    // After a change of the text the answer replaces the ideas, so the titles given so far are not sent.
    const replace = changed;
    lock.current = true;
    setBusy(true);
    setNote("");
    setError("");
    const r = await p
      .suggest(text, replace ? [] : ideas.map((i) => i.title), aiNow)
      .catch(() => ({ ok: false as const, message: tr("cookAiFailed") }));
    lock.current = false;
    setBusy(false);
    // The text changed while the AI was working: its answer belongs to the old text.
    if (text !== current.current) {
      if (current.current.trim().length > 0) setNote(tr("cookAiStale"));
      return;
    }
    if (!r.ok) {
      setError(r.message);
      return;
    }
    setAsked(text);
    setIdeas((old) => (replace ? r.ideas : [...old, ...r.ideas]));
    // "More suggestions" adds its list to the one before, so the cards of the first answer do not change.
    setAiItems((old) =>
      replace ? r.items : [...old, ...r.items.filter((i) => !old.some((o) => o.toLowerCase() === i.toLowerCase()))],
    );
    if (r.ideas.length === 0) setError(tr(ideas.length && !replace ? "cookIdeasNone" : "cookIdeasEmpty"));
    else p.say(tr(r.ideas.length === 1 ? "cookIdeasDoneOne" : "cookIdeasDone", { n: r.ideas.length }));
  };
  return { changed, aiItems, ideas, note, error, busy, saving, setSaving, lock, textChanged, ask };
}
