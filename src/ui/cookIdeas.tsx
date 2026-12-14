// "What can I cook?" (#249, part 2; #593): the section "Ideas from your AI" below the own recipes. Only with an own AI set up.
// The ideas come with the answer of "Suggest recipes" (src/ui/useCookAi.tsx); "Save as recipe" asks for the full recipe
// and creates a note (marked as made by the AI, without a source address) that opens. Nothing is stored here; the answers
// are untrusted data and arrive cut down and as plain text (src/cookAi.ts, src/suggestAi.ts).
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import { splitIdea, type Idea } from "../suggestAi";
import { COOK_PICK_ID, describedBy, pickedName, pickReason, type AiPickState } from "./aiPicker";
import type { CookAiState, CookAsk } from "./useCookAi";
import { PictureQuestion, usePictureQuestion, type PictureApi } from "./cookPictureQuestion";

/** What the host gives the page: the own AI's requests. */
export interface CookIdeasApi {
  /** "Suggest recipes": suggests ideas for the text (#593). */
  suggest: CookAsk;
  /** Saves an idea as a recipe note; the path of the new note. Text and cover picture come from the AI `aiId` (ADR 0022 decision 2). */
  save: (idea: Idea, aiId: string | undefined) => Promise<{ ok: boolean; message?: string; path?: string }>;
  /** Pictures from the own AI (ADR 0013): the question about the cost before the first one. */
  picture?: PictureApi;
}

export function CookIdeas(p: {
  api: CookIdeasApi;
  /** The state of the page's AI action: the ideas, and whether a request or a saving runs. */
  ai: CookAiState;
  /** The choice of the AI (ADR 0022), shared with "Suggest recipes": the same kind of action. */
  choice: AiPickState;
  /** The text the ideas belong to. */
  text: string;
  /** The ingredients an idea is checked against when it is drawn: the AI's own list of its answer while the text is the one it read, else the plugin's reading of the text. */
  items: string[];
  onOpen: (path: string) => void;
  /** Announces a result for screen readers. */
  say: (text: string) => void;
}) {
  const { ai } = p;
  const [error, setError] = useState("");
  // Mounted or not: an answer that arrives after the section was left is dropped.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const write = async (idea: Idea, n: number) => {
    if (ai.lock.current) return;
    let task: Promise<void> | undefined;
    p.choice.run((aiNow) => {
      task = writeWith(idea, n, aiNow);
    });
    await task;
  };
  const writeWith = async (idea: Idea, n: number, aiNow: string | undefined) => {
    ai.lock.current = true;
    ai.setSaving(n);
    setError("");
    const r = await p.api.save(idea, aiNow).catch(() => ({ ok: false, message: tr("cookAiFailed"), path: undefined }));
    ai.lock.current = false;
    if (!alive.current) return;
    ai.setSaving(null);
    if (r.ok && r.path) {
      p.say(r.message ?? tr("cookIdeaSaved", { title: idea.title }));
      p.onOpen(r.path);
    } else setError(r.message ?? tr("cookAiFailed"));
  };
  // The question goes with the text and when another AI is chosen (it was asked for the price of the first one).
  const q = usePictureQuestion({
    picture: p.api.picture,
    aiId: p.choice.now,
    locked: () => ai.lock.current,
    write,
    say: p.say,
    reset: `${p.text}\n${p.choice.pick?.id ?? ""}`,
  });
  const cards = useMemo(() => ai.ideas.map((i) => ({ ...i, ...splitIdea(i, p.items) })), [ai.ideas, p.items]);
  const working = ai.busy || ai.saving !== null;
  // The save buttons are described by the line that names the AI which writes the recipe, and by the reason only.
  const hint = ["rz-da-ideen-hinweis", pickReason(p.choice.pick, COOK_PICK_ID)];
  const name = pickedName(p.choice.pick);
  return (
    <section class="rz-da-ideen" aria-labelledby="rz-da-ideen-titel">
      <h3 id="rz-da-ideen-titel" class="rz-da-ideen-titel" tabIndex={-1}>
        {tr("cookIdeasTitle")}
      </h3>
      <p id="rz-da-ideen-hinweis" class="rz-leise">
        {name ? tr("cookIdeasWriteNoteChosen", { name }) : tr("cookIdeasWriteNote")}
      </p>
      {error && (
        <p class="rz-da-fehler" role="alert">
          {error}
        </p>
      )}
      <ul class="rz-da-liste">
        {cards.map((idea, n) => (
          <IdeaCard
            key={`${n}-${idea.title}`}
            idea={idea}
            n={n}
            working={working}
            saving={ai.saving === n}
            hint={hint}
            onSave={() => void q.request(ai.ideas[n], n)}
          >
            {q.asking?.n === n && (
              <PictureQuestion n={n} price={q.asking.price} answer={(on) => void q.answer(on)} innerRef={q.ref} />
            )}
          </IdeaCard>
        ))}
      </ul>
    </section>
  );
}

/** One idea: its title, what it uses and what is missing, and the button that saves it (the cost question stands below). */
function IdeaCard(p: {
  idea: Idea;
  n: number;
  working: boolean;
  saving: boolean;
  /** What the button that sends is described by besides the idea: the sentence that names the AI. */
  hint: string[];
  onSave: () => void;
  children?: ComponentChildren;
}) {
  const { idea, n } = p;
  return (
    <li class="rz-da-karte rz-da-idee">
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
          aria-describedby={describedBy(`rz-da-idee-${n}`, ...p.hint)}
          aria-disabled={p.working}
          onClick={p.onSave}
        >
          {p.saving ? tr("cookIdeaSaving") : tr("cookIdeaSave")}
        </button>
      </div>
      {p.children}
    </li>
  );
}
