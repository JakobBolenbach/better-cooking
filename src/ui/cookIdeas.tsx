// "What can I cook?" (#249, part 2): the section "Ideas from your AI" below the own recipes. Only with an own AI set up.
// "Suggest recipes" sends the understood ingredients (the chips) to it on a click and shows three ideas; "More
// suggestions" asks for three more and names the titles already given. "Save as recipe" asks for the full recipe and
// creates a note (marked as made by the AI, without a source address) that opens. Nothing is stored here; the answers
// are untrusted data and arrive cut down and as plain text (src/suggestAi.ts).
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { readingKey } from "../haveCompare";
import { tr } from "../i18n";
import type { Idea } from "../suggestAi";
import { AiPicker, describedBy, pickHint, type AiPickState } from "./aiPicker";
import { PictureQuestion, usePictureQuestion, type PictureApi } from "./cookPictureQuestion";

/** What the host gives the section: the own AI's two requests. */
export interface CookIdeasApi {
  suggest: (
    items: string[],
    given: string[],
    aiId: string | undefined,
  ) => Promise<{ ok: true; ideas: Idea[] } | { ok: false; message: string }>;
  /** Saves an idea as a recipe note; the path of the new note. Text and cover picture come from the AI `aiId` (ADR 0022 decision 2). */
  save: (idea: Idea, aiId: string | undefined) => Promise<{ ok: boolean; message?: string; path?: string }>;
  /** Pictures from the own AI (ADR 0013): the question about the cost before the first one. */
  picture?: PictureApi;
}

/** The id of the page's one picker (beside "Read with my AI", or here without it); the ideas button points to it. */
export const COOK_PICK_ID = "rz-da-ki-wahl";

export function CookIdeas(p: {
  api: CookIdeasApi;
  /** The ingredients understood now (the chips). */
  items: string[];
  /** The choice of the AI (ADR 0022), shared with the reading of the page: the same kind of action. */
  choice: AiPickState;
  /** Shows the picker here: only when the page has no "Read with my AI", whose row holds the page's one picker. */
  picker?: boolean;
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
  const ask = () => {
    if (!lock.current && p.items.length > 0) p.choice.run((aiNow) => void askWith(aiNow));
  };
  const askWith = async (aiNow: string | undefined) => {
    lock.current = true;
    const asked = key;
    setBusy(true);
    setError("");
    const r = await p.api
      .suggest(
        p.items,
        ideas.map((i) => i.title),
        aiNow,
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
  const write = async (idea: Idea, n: number) => {
    if (lock.current) return;
    let task: Promise<void> | undefined;
    p.choice.run((aiNow) => {
      task = writeWith(idea, n, aiNow);
    });
    await task;
  };
  const writeWith = async (idea: Idea, n: number, aiNow: string | undefined) => {
    lock.current = true;
    setSaving(n);
    setError("");
    const r = await p.api.save(idea, aiNow).catch(() => ({ ok: false, message: tr("cookAiFailed"), path: undefined }));
    lock.current = false;
    if (!alive.current) return;
    setSaving(null);
    if (r.ok && r.path) {
      p.say(r.message ?? tr("cookIdeaSaved", { title: idea.title }));
      p.onOpen(r.path);
    } else setError(r.message ?? tr("cookAiFailed"));
  };
  // The question goes with the ingredients and when another AI is chosen (it was asked for the price of the first one).
  const q = usePictureQuestion({
    picture: p.api.picture,
    aiId: p.choice.now,
    locked: () => lock.current,
    write,
    say: p.say,
    reset: `${key}\n${p.choice.pick?.id ?? ""}`,
  });
  const working = busy || saving !== null;
  const hint = pickHint(p.choice.pick, COOK_PICK_ID);
  // With a choice the sentence names the AI, as the picker may stand far above (beside "Read with my AI").
  const chosen =
    p.choice.pick && p.choice.pick.show !== "none"
      ? p.choice.pick.options.find((o) => o.id === p.choice.pick?.id)
      : undefined;
  return (
    <section class="rz-da-ideen" aria-labelledby="rz-da-ideen-titel">
      <h3 id="rz-da-ideen-titel" class="rz-da-ideen-titel" tabIndex={-1}>
        {tr("cookIdeasTitle")}
      </h3>
      <div class="rz-da-ki">
        {p.picker && (
          <AiPicker pick={p.choice.pick} choose={p.choice.choose} id={COOK_PICK_ID} name={tr("aiPickSuggest")} />
        )}
        <button
          type="button"
          class="rz-knopf rz-knopf-klein"
          aria-disabled={working || p.items.length === 0}
          aria-describedby={describedBy("rz-da-ideen-hinweis", hint)}
          onClick={() => void ask()}
        >
          {busy ? tr("cookIdeasAsking") : ideas.length ? tr("cookIdeasMore") : tr("cookIdeasAsk")}
        </button>
        <span id="rz-da-ideen-hinweis" class="rz-leise">
          {p.items.length === 0
            ? tr("cookIdeasNeed")
            : chosen
              ? tr("cookIdeasNoteChosen", { name: chosen.label })
              : tr("cookIdeasNote")}
        </span>
      </div>
      {error && (
        <p class="rz-da-fehler" role="alert">
          {error}
        </p>
      )}
      <ul class="rz-da-liste">
        {ideas.map((idea, n) => (
          <IdeaCard
            key={`${n}-${idea.title}`}
            idea={idea}
            n={n}
            working={working}
            saving={saving === n}
            hint={hint}
            onSave={() => void q.request(idea, n)}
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
  /** The fixed line "with: X" of the choice, so a screen reader hears it at the button that sends. */
  hint: string;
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
          aria-describedby={describedBy(`rz-da-idee-${n}`, p.hint)}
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
