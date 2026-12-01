// "What can I cook?" (#249, part 2): the section "Ideas from your AI" below the own recipes. Only with an own AI set up.
// "Suggest recipes" sends the understood ingredients (the chips) to it on a click and shows three ideas; "More
// suggestions" asks for three more and names the titles already given. "Save as recipe" asks for the full recipe and
// creates a note (marked as made by the AI, without a source address) that opens. Nothing is stored here; the answers
// are untrusted data and arrive cut down and as plain text (src/suggestAi.ts).
import { useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import type { Idea } from "../suggestAi";

/** What the host gives the section: the own AI's two requests. */
export interface CookIdeasApi {
  suggest: (items: string[], given: string[]) => Promise<{ ok: true; ideas: Idea[] } | { ok: false; message: string }>;
  /** Saves an idea as a recipe note; the path of the new note. */
  save: (idea: Idea) => Promise<{ ok: boolean; message?: string; path?: string }>;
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
  // The section may be left while a request runs: its answer is then dropped.
  const alive = useRef(true);
  alive.current = true;
  const ask = async () => {
    if (busy || saving !== null || p.items.length === 0) return;
    setBusy(true);
    setError("");
    const r = await p.api
      .suggest(
        p.items,
        ideas.map((i) => i.title),
      )
      .catch(() => ({ ok: false as const, message: tr("cookAiFailed") }));
    setBusy(false);
    if (r.ok) {
      setIdeas((old) => [...old, ...r.ideas]);
      p.say(tr("cookIdeasDone", { n: r.ideas.length }));
    } else setError(r.message);
  };
  const save = async (idea: Idea, n: number) => {
    if (busy || saving !== null) return;
    setSaving(n);
    setError("");
    const r = await p.api.save(idea).catch(() => ({ ok: false, message: tr("cookAiFailed"), path: undefined }));
    setSaving(null);
    if (r.ok && r.path) {
      p.say(tr("cookIdeaSaved", { title: idea.title }));
      p.onOpen(r.path);
    } else setError(r.message ?? tr("cookAiFailed"));
  };
  const working = busy || saving !== null;
  return (
    <section class="rz-da-ideen" aria-labelledby="rz-da-ideen-titel">
      <h3 id="rz-da-ideen-titel" class="rz-da-ideen-titel">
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
          </li>
        ))}
      </ul>
    </section>
  );
}
