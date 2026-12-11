// "What can I cook?": the part of "Read with my AI" (#249, #264): the state of the AI's reading, the request on a click,
// the button and the visible result line under it. The page (src/ui/cookPage.tsx) keeps the text and the chips.
import { useEffect, useRef, useState } from "preact/hooks";
import { compareReadings, isWeakReading, readingKey, readingLine } from "../haveCompare";
import { haveItems } from "../haveText";
import { tr } from "../i18n";

/** The own AI reads a text: the ingredients on hand, or a message in the UI language. `aiId`: the AI the user chose. */
export type CookRead = (
  text: string,
  aiId: string | undefined,
) => Promise<{ ok: true; items: string[] } | { ok: false; message: string }>;

/** How long the text rests before the button is judged (typing a sentence must not make it jump between two looks). */
export const SETTLE_MS = 700;

/** `value` after it has stayed the same for `ms`. */
function useSettled(value: string, ms: number): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return settled;
}

export interface CookAiState {
  /** What the AI read (replaces the reading of the text until the text really changes); null without a reading. */
  aiItems: string[] | null;
  /** The keys of the chips the AI added to the plugin's reading, to mark them. */
  aiAdded: ReadonlySet<string>;
  /** The visible line under the button: what the AI read differently, or why nothing happened (also for screen readers). */
  note: string;
  error: string;
  busy: boolean;
  /** The button is the main one: the plugin's own reading of the text (once it rests) finds nothing or looks weak. */
  primary: boolean;
  /** To call when the text changed (a different text, not the same one again). */
  textChanged: (text: string) => void;
  readWithAi: () => Promise<void>;
}

/** The state of the AI's reading for the text `input`; `onFresh` is called when a new reading of the AI replaces the chips. */
export function useCookAiRead(
  read: CookRead | undefined,
  input: string,
  onFresh: () => void,
  /** The AI chosen right now (read at the click, so a choice counts only when the action starts); null: the choice shown was stale, nothing is sent. */
  aiId: () => string | undefined | null = () => undefined,
): CookAiState {
  const [aiItems, setAiItems] = useState<string[] | null>(null);
  const [aiAdded, setAiAdded] = useState<ReadonlySet<string>>(new Set());
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // The text as it is now, for an answer that arrives later.
  const current = useRef(input);
  current.current = input;
  const typed = input.trim().length > 0;
  const settled = useSettled(input, SETTLE_MS);
  // The verdict is only made again when a new text has rested; clearing the field or showing the AI's reading drops it,
  // so the button does not jump while typing goes on (also after a reading or after clearing).
  const [weak, setWeak] = useState(false);
  // The look that was shown when a request started: it stays while the request runs, so a focused button keeps its form.
  const [frozen, setFrozen] = useState<boolean | null>(null);
  const restsNow = input === settled;
  // The text of the last click: its verdict was made at the click, so resting again never judges it a second time.
  const clicked = useRef<string | null>(null);
  useEffect(() => {
    // Not while a request runs or the AI's reading is shown; a text that was cleared and typed again unchanged rests at once.
    if (busy || aiItems || !restsNow) return;
    if (settled === clicked.current) return;
    clicked.current = null;
    setWeak(settled.trim().length > 0 && isWeakReading(settled, haveItems(settled)));
  }, [settled, restsNow, typed, busy, aiItems]);
  useEffect(() => {
    if (!typed) setWeak(false);
  }, [typed]);
  // Never for an empty field (a click there only gives a hint), and not while the AI's reading is shown.
  const primary = frozen ?? (typed && !aiItems && weak);
  const textChanged = (text: string) => {
    // The note stays until something new happens (a click, an empty field), so it can be read while typing goes on.
    setNote((n) => (!text.trim() ? "" : aiItems ? tr("cookAiReset") : n === tr("cookAiEmpty") ? "" : n));
    setAiItems(null);
    setAiAdded(new Set());
    setError("");
  };
  const readWithAi = async () => {
    if (!read || busy) return;
    if (!typed) {
      setNote(tr("cookAiEmpty"));
      return;
    }
    const aiNow = aiId();
    if (aiNow === null) return;
    const asked = input;
    // The verdict is made for the text at the click, never later; the look stays until the request is over.
    const look = primary;
    clicked.current = asked;
    setFrozen(look);
    setWeak(isWeakReading(asked, haveItems(asked)));
    setBusy(true);
    setNote("");
    setError("");
    const r = await read(asked, aiNow).catch(() => ({ ok: false as const, message: tr("cookAiFailed") }));
    setBusy(false);
    setFrozen(null);
    // The text changed while the AI was reading: its answer belongs to the old text.
    if (asked !== current.current) {
      // The verdict of the old text does not carry over: the look stays as it was until the new text rests.
      // An emptied field has no verdict and no note (clearing it dropped both).
      clicked.current = null;
      const stillTyped = current.current.trim().length > 0;
      setWeak(look && stillTyped);
      if (stillTyped) setNote(tr("cookAiStale"));
      return;
    }
    if (r.ok) {
      const diff = compareReadings(haveItems(asked), r.items);
      setAiItems(r.items);
      setAiAdded(new Set(diff.added.map(readingKey)));
      setWeak(false);
      onFresh();
      setNote(readingLine(diff));
    } else setError(r.message);
  };
  return { aiItems, aiAdded, note, error, busy, primary, textChanged, readWithAi };
}
