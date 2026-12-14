// "What can I cook?": the one AI action of the page (#593), "Suggest recipes": the state of its answer and the request on
// a click. The answer holds the ingredients the AI read out of the text (they replace the reading of the plugin and
// become the chips) and the recipe ideas, both from one request. When the text changes afterwards (#600) the ideas and
// the AI's reading stay: the chips are the AI's reading with the change applied on top (src/cookReading.ts), a quiet
// line says that the AI has not read the change, and only the next click asks again and replaces the ideas. The page
// (src/ui/cookPage.tsx) keeps the text and the chips and draws the button; the ideas are drawn by src/ui/cookIdeas.tsx.
import { useMemo, useRef, useState } from "preact/hooks";
import { carryReading } from "../cookReading";
import { compareReadings, readingKey, readingLine } from "../haveCompare";
import { haveItems } from "../haveText";
import { tr } from "../i18n";
import type { Idea } from "../suggestAi";

/** The own AI reads the text and suggests ideas: the ingredients it read and three ideas, or a message in the UI language. `aiId`: the AI the user chose. */
export type CookAsk = (
  text: string,
  given: string[],
  /** The names of the chips the user took away: not at home. */
  removed: string[],
  aiId: string | undefined,
) => Promise<{ ok: true; items: string[]; ideas: Idea[] } | { ok: false; message: string }>;

interface Answer {
  asked: string;
  /** The plugin's reading of `asked`. */
  before: string[];
  items: string[];
  line: string;
}

export interface CookAiState {
  /** What the AI read, with the change of the text since then applied on top; null without an answer. */
  aiItems: string[] | null;
  /** The text changed since the AI read it: the next click on the button asks again and replaces the ideas. */
  changed: boolean;
  /** The keys of the chips the AI added to the plugin's reading, to mark them. */
  aiAdded: ReadonlySet<string>;
  /** The ideas given so far ("More suggestions" adds to them; after a change of the text the next answer replaces them). */
  ideas: Idea[];
  /** The visible line under the button: what the AI read differently, or why nothing happened (also for screen readers). */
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
  /** To call when a chip's cross (`key`: the chip) took its entry out of the text: for an answer about the text on the page nothing changed for the AI, it now belongs to `text`. */
  textTakenOut: (text: string, key: string) => void;
  ask: () => Promise<void>;
}

/** The plugin's reading without the names away (`away`: their keys) that the AI's list does not hold. */
const withoutAway = (list: readonly string[], away: readonly string[]) => {
  const gone = new Set(away);
  return list.filter((i) => !gone.has(readingKey(i)));
};
const withoutUndelivered = (reading: string[], away: readonly string[], ai: readonly string[]) => {
  const gone = new Set(away);
  for (const i of ai) gone.delete(readingKey(i));
  return reading.filter((i) => !gone.has(readingKey(i)));
};

/**
 * The state of the AI's answer for the text `input`. `removed`: the names of the chips the user took away, read at the
 * click and sent with the text, so they reach neither the ingredients nor the ideas. `aiId`: the AI chosen right now, read
 * at the click, so a choice counts only when the action starts (null: the choice shown was stale, nothing is sent).
 */
export function useCookAi(p: {
  suggest: CookAsk | undefined;
  input: string;
  /** The plugin's reading of `input` (the page works it out once). */
  local: string[];
  aiId: () => string | undefined | null;
  removed: () => string[];
  /** Announces a result for screen readers. */
  say: (text: string) => void;
}): CookAiState {
  // The answer: the text it belongs to and the plugin's reading of it, the list the AI read and the line about it.
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [aiAdded, setAiAdded] = useState<ReadonlySet<string>>(new Set());
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState<number | null>(null);
  const lock = useRef(false);
  // The text as it is now, for an answer that arrives later.
  const current = useRef(p.input);
  current.current = p.input;
  const typed = p.input.trim().length > 0;
  const aiItems = useMemo(
    () => (answer ? carryReading(answer.items, answer.before, p.local) : null),
    [answer, p.local],
  );
  const changed = answer !== null && answer.asked !== p.input;
  const textChanged = (text: string) => {
    if (!text.trim()) {
      // An empty field resets everything.
      setAnswer(null);
      setAiAdded(new Set());
      setIdeas([]);
      setNote("");
    } else if (answer) {
      // The note stays until something new happens (a click, an empty field), so it can be read while typing goes on.
      setNote(text === answer.asked ? answer.line : tr("cookAiChanged", { button: tr("cookIdeasAsk") }));
    } else setNote((n) => (n === tr("cookAiEmpty") ? "" : n));
    setError("");
  };
  // For an answer that is still about the text on the page nothing changed for the AI: it now belongs to the new text
  // without the chip, and its line is worked out again. After a change by typing the cross is a normal change (an
  // emptied field is not reset by a cross).
  const textTakenOut = (text: string, key: string) => {
    if (!answer || answer.asked !== p.input) {
      if (text.trim()) textChanged(text);
      return;
    }
    // The AI's list stays as it read it. `before` leaves out the names away that the AI did not deliver, so a name that comes
    // back later is new against it; one the AI delivered anyway stays in it and goes when it leaves the text.
    const gone = [key, ...p.removed().map(readingKey)];
    const reading = haveItems(text);
    const before = withoutUndelivered(reading, gone, answer.items);
    const line = readingLine(compareReadings(withoutAway(reading, gone), withoutAway(answer.items, gone)));
    setAnswer({ ...answer, asked: text, before, line });
    setNote(line);
  };
  const ask = async () => {
    if (!p.suggest || lock.current) return;
    if (!typed) {
      setNote(tr("cookAiEmpty"));
      return;
    }
    const aiNow = p.aiId();
    if (aiNow === null) return;
    const asked = p.input;
    // The names the user took away are sent as "not at home": they are no part of what the AI is compared with.
    const removed = p.removed();
    const away = new Set(removed.map(readingKey));
    // After a change of the text the answer replaces the ideas, so the titles given so far are not sent.
    const replace = changed;
    lock.current = true;
    setBusy(true);
    setNote("");
    setError("");
    const r = await p
      .suggest(asked, replace ? [] : ideas.map((i) => i.title), removed, aiNow)
      .catch(() => ({ ok: false as const, message: tr("cookAiFailed") }));
    lock.current = false;
    setBusy(false);
    // The text changed while the AI was working: its answer belongs to the old text.
    if (asked !== current.current) {
      if (current.current.trim().length > 0) setNote(tr("cookAiStale"));
      return;
    }
    if (!r.ok) {
      setError(r.message);
      return;
    }
    const local = haveItems(asked);
    const diffBase = withoutUndelivered(local, [...away], r.items);
    // What the line compares leaves the names away out on both sides: the user removed them, the AI did not leave them out.
    const diff = compareReadings(withoutAway(local, [...away]), withoutAway(r.items, [...away]));
    const line = readingLine(diff);
    setAnswer({ asked, before: diffBase, items: r.items, line });
    setAiAdded(new Set(diff.added.map(readingKey)));
    setIdeas((old) => (replace ? r.ideas : [...old, ...r.ideas]));
    setNote(line);
    // Good ingredients are kept even when there is nothing new to suggest.
    if (r.ideas.length === 0) setError(tr(ideas.length && !replace ? "cookIdeasNone" : "cookIdeasEmpty"));
    else p.say(tr(r.ideas.length === 1 ? "cookIdeasDoneOne" : "cookIdeasDone", { n: r.ideas.length }));
  };
  return {
    aiItems,
    changed,
    aiAdded,
    ideas,
    note,
    error,
    busy,
    saving,
    setSaving,
    lock,
    textChanged,
    textTakenOut,
    ask,
  };
}
