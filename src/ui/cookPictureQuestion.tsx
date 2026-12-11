// The cost question before the first picture of an idea (ADR 0013, #267): it stands under the idea that was clicked until it
// is answered. The provider can change in the settings while it stands, so the price is asked for again on every answer; an
// answer is only taken for the price the user has seen (a changed price is shown and announced, and the next answer counts).
import { useEffect, useRef, useState } from "preact/hooks";
import { priceText } from "../aiImage";
import { tr } from "../i18n";
import type { Idea } from "../suggestAi";

/** Pictures from the own AI: the question about the cost before the first one, and the answer to remember. */
export interface PictureApi {
  /** The price to name, when the question is due (the provider can make pictures and the user has not answered); else undefined. */
  question: (aiId: string | undefined) => { min: number; max: number } | undefined;
  /** The answer counts for the AI `aiId` that asked (each AI has its own picture settings, ADR 0022). */
  answer: (on: boolean, aiId: string | undefined) => Promise<void>;
}

interface Asking {
  idea: Idea;
  n: number;
  price: string;
}

/** The price to name now, or undefined when no question is due. */
const priceNow = (picture: PictureApi | undefined, aiId: string | undefined) => {
  const due = picture?.question(aiId);
  return due && priceText(due);
};

export function usePictureQuestion(o: {
  picture?: PictureApi;
  /** The AI chosen right now; the question and the answer are about this one. */
  aiId?: () => string | undefined | null;
  /** A request is running: nothing starts. */
  locked: () => boolean;
  /** Saves the idea as a recipe. */
  write: (idea: Idea, n: number) => Promise<void>;
  say: (text: string) => void;
  /** The question goes when this changes (the ingredients). */
  reset: string;
}) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (asking) ref.current?.focus();
  }, [asking]);
  useEffect(() => setAsking(null), [o.reset]);
  /** "Save as recipe" on an idea: the question first when it is due. */
  const request = async (idea: Idea, n: number) => {
    if (o.locked()) return;
    const ai = o.aiId?.();
    if (ai === null) return;
    const price = priceNow(o.picture, ai);
    if (price) setAsking({ idea, n, price });
    else await o.write(idea, n);
  };
  const answer = async (on: boolean) => {
    if (!asking || o.locked()) return;
    const { idea, n } = asking;
    const ai = o.aiId?.();
    if (ai === null) return;
    const price = priceNow(o.picture, ai);
    if (price && price !== asking.price) {
      // Another provider since the question was shown: the answer would count for a price the user has not seen.
      setAsking({ idea, n, price });
      o.say(tr("cookPicChanged", { price }));
      return;
    }
    setAsking(null);
    if (price) await o.picture?.answer(on, ai).catch(() => undefined);
    await o.write(idea, n);
  };
  return { asking, request, answer, ref };
}

export function PictureQuestion(p: {
  n: number;
  price: string;
  answer: (on: boolean) => void;
  innerRef: { current: HTMLDivElement | null };
}) {
  const text = `rz-da-bild-text-${p.n}`;
  return (
    <div
      class="rz-da-frage"
      role="group"
      tabIndex={-1}
      ref={p.innerRef}
      aria-labelledby={`rz-da-bild-${p.n}`}
      aria-describedby={text}
    >
      <strong id={`rz-da-bild-${p.n}`}>{tr("cookPicTitle")}</strong>
      <p id={text} class="rz-leise">
        {tr("cookPicAsk", { price: p.price })}
      </p>
      <div class="rz-da-aktion">
        <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => p.answer(true)}>
          {tr("cookPicYes")}
        </button>
        <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => p.answer(false)}>
          {tr("cookPicNo")}
        </button>
      </div>
    </div>
  );
}
