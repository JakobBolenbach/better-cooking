// "What can I cook?" (#249, part 2): the section "Ideas from your AI" below the own recipes. Only with an own AI set up.
// "Suggest recipes" sends the understood ingredients (the chips) to it on a click and shows three ideas; "More
// suggestions" asks for three more and names the titles already given. "Save as recipe" asks for the full recipe and
// creates a note (marked as made by the AI, without a source address) that opens. Nothing is stored here; the answers
// are untrusted data and arrive cut down and as plain text (src/suggestAi.ts).
import { useEffect, useRef, useState } from "preact/hooks";
import { readingKey } from "../haveCompare";
import { tr } from "../i18n";
import type { Idea } from "../suggestAi";

/** What the host gives the section: the own AI's two requests. */
export interface CookIdeasApi {
  suggest: (items: string[], given: string[]) => Promise<{ ok: true; ideas: Idea[] } | { ok: false; message: string }>;
  /** Saves an idea as a recipe note; the path of the new note. */
  save: (idea: Idea) => Promise<{ ok: boolean; message?: string; path?: string }>;
  /** Pictures from the own AI (ADR 0013): the question about the cost before the first one, and the answer to remember. */
  picture?: {
    /** The price to name, when the question is due (the provider can make pictures and the user has not answered); else undefined. */
    question: () => { min: number; max: number } | undefined;
    answer: (on: boolean) => Promise<void>;
  };
}

export function CookIdeas(p: {
  api: CookIdeasApi;
  /** The ingredients understood now (the chips). */
  items: string[];
  onOpen: (path: string) => void;
  /** Announces a result for screen readers. */
  say: (text: string) => void;
}) {
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState<number | null>(null);
  const [error, setError] = useState("");
  // Mounted or not: an answer that arrives after the section was left is dropped. The lock stops a second request in
  // the time between a click and the next render.
  const alive = useRef(true);
  const lock = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // The ideas belong to the ingredients they were asked for: when those change they go, and so does an answer on its way.
  // The ingredients are compared by identity, so a change of spelling alone ("Tomaten" to "Tomate") keeps them.
  const key = [...new Set(p.items.map(readingKey))].sort().join("\n");
  const current = useRef(key);
  current.current = key;
  useEffect(() => {
    setIdeas([]);
    setError("");
  }, [key]);
  const ask = async () => {
    if (lock.current || p.items.length === 0) return;
    lock.current = true;
    const asked = key;
    setBusy(true);
    setError("");
    const r = await p.api
      .suggest(
        p.items,
        ideas.map((i) => i.title),
      )
      .catch(() => ({ ok: false as const, message: tr("cookAiFailed") }));
    lock.current = false;
    if (!alive.current) return;
    setBusy(false);
    if (asked !== current.current) return;
    if (r.ok) {
      setIdeas((old) => [...old, ...r.ideas]);
      p.say(tr(r.ideas.length === 1 ? "cookIdeasDoneOne" : "cookIdeasDone", { n: r.ideas.length }));
    } else setError(r.message);
  };
  // The cost question before the first picture: it stands under the idea that was clicked until it is answered.
  const [asking, setAsking] = useState<{ idea: Idea; n: number; price: string } | null>(null);
  const questionRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (asking) questionRef.current?.focus();
  }, [asking]);
  useEffect(() => setAsking(null), [key]);
  /** The price to name now: the provider can change in the settings while the question stands, so it is asked for again. */
  const priceNow = () => {
    const due = p.api.picture?.question();
    return due && (due.min === due.max ? String(due.min) : tr("picPriceRange", { min: due.min, max: due.max }));
  };
  const save = async (idea: Idea, n: number) => {
    if (lock.current) return;
    const price = priceNow();
    if (price) {
      setAsking({ idea, n, price });
      return;
    }
    await write(idea, n);
  };
  const answer = async (on: boolean) => {
    if (!asking || lock.current) return;
    const { idea, n } = asking;
    const price = priceNow();
    if (price && price !== asking.price) {
      // Another provider since the question was shown: the answer would count for a price the user has not seen.
      setAsking({ idea, n, price });
      return;
    }
    setAsking(null);
    if (price) await p.api.picture?.answer(on).catch(() => undefined);
    await write(idea, n);
  };
  const write = async (idea: Idea, n: number) => {
    if (lock.current) return;
    lock.current = true;
    setSaving(n);
    setError("");
    const r = await p.api.save(idea).catch(() => ({ ok: false, message: tr("cookAiFailed"), path: undefined }));
    lock.current = false;
    if (!alive.current) return;
    setSaving(null);
    if (r.ok && r.path) {
      p.say(r.message ?? tr("cookIdeaSaved", { title: idea.title }));
      p.onOpen(r.path);
    } else setError(r.message ?? tr("cookAiFailed"));
  };
  const working = busy || saving !== null;
  return (
    <section class="rz-da-ideen" aria-labelledby="rz-da-ideen-titel">
      <h3 id="rz-da-ideen-titel" class="rz-da-ideen-titel" tabIndex={-1}>
        {tr("cookIdeasTitle")}
      </h3>
      <div class="rz-da-ki">
        <button
          type="button"
          class="rz-knopf rz-knopf-klein"
          aria-disabled={working || p.items.length === 0}
          aria-describedby="rz-da-ideen-hinweis"
          onClick={() => void ask()}
        >
          {busy ? tr("cookIdeasAsking") : ideas.length ? tr("cookIdeasMore") : tr("cookIdeasAsk")}
        </button>
        <span id="rz-da-ideen-hinweis" class="rz-leise">
          {p.items.length === 0 ? tr("cookIdeasNeed") : tr("cookIdeasNote")}
        </span>
      </div>
      {error && (
        <p class="rz-da-fehler" role="alert">
          {error}
        </p>
      )}
      <ul class="rz-da-liste">
        {ideas.map((idea, n) => (
          <li key={`${n}-${idea.title}`} class="rz-da-karte rz-da-idee">
            <strong id={`rz-da-idee-${n}`} class="rz-da-titel-text">
              {idea.title}
            </strong>
            {idea.description && <span class="rz-da-beschr">{idea.description}</span>}
            <span class="rz-da-stand">
              {idea.uses.length ? tr("cookIdeaUses", { list: idea.uses.join(", ") }) : tr("cookIdeaUsesNone")}
            </span>
            <span class="rz-da-fehlt">
              {idea.missing.length ? tr("cookMissing", { list: idea.missing.join(", ") }) : tr("cookAll")}
            </span>
            <div class="rz-da-aktion">
              <button
                type="button"
                class="rz-knopf rz-knopf-klein"
                aria-describedby={`rz-da-idee-${n}`}
                aria-disabled={working}
                onClick={() => void save(idea, n)}
              >
                {saving === n ? tr("cookIdeaSaving") : tr("cookIdeaSave")}
              </button>
            </div>
            {asking?.n === n && (
              <div class="rz-da-frage" role="group" tabIndex={-1} ref={questionRef} aria-labelledby={`rz-da-bild-${n}`}>
                <strong id={`rz-da-bild-${n}`}>{tr("cookPicTitle")}</strong>
                <p class="rz-leise">{tr("cookPicAsk", { price: asking.price })}</p>
                <div class="rz-da-aktion">
                  <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => void answer(true)}>
                    {tr("cookPicYes")}
                  </button>
                  <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => void answer(false)}>
                    {tr("cookPicNo")}
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
