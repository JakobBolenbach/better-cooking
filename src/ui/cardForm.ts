// The state and the actions of the card dialog (issue #238): the fields, saving with compare and set, deleting, and the photo
// that is saved only when the card is. If the card changed in the note meanwhile, the dialog loads the card again and the user
// tries once more. A photo saved for a dialog that is then closed without saving is removed again (only a file this session made).
import { useEffect, useRef, useState } from "preact/hooks";
import type { Card, CardEntry, CardResult } from "../cardsNote";
import { numberProblem } from "../cardShow";
import { tr } from "../i18n";
import type { CardDialog, CardsApi } from "./cardsUi";

const EMPTY: Card = { name: "", number: "", type: "ean13", photo: "" };
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The photo this dialog saved for the picked file (reused when saving is tried again) and whether the card was written; the photo of a dialog closed without saving goes back. */
function useSavedPhoto(api: CardsApi) {
  const saved = useRef<{ file: File; target: string } | null>(null);
  const committed = useRef(false);
  const latest = useRef(api);
  latest.current = api;
  const drop = () => {
    if (saved.current && !committed.current) latest.current.onPhotoDrop(saved.current.target);
    saved.current = null;
  };
  useEffect(() => () => drop(), []);
  /** The link target for the card: the photo saved for the picked file (saved once, also when saving is tried again), else the one it has. */
  const resolve = async (name: string, file: File | null, now: string): Promise<string | undefined> => {
    if (!file) return now;
    if (saved.current?.file !== file) {
      const target = await latest.current.onPhoto(name, file);
      if (!target) return undefined;
      saved.current = { file, target };
    }
    return saved.current.target;
  };
  return { saved, committed, drop, resolve };
}

/** What is wrong with the name: empty, or another card of the note has it (a name that was not changed is left alone). */
function nameProblem(name: string, before: CardEntry | undefined, cards: CardEntry[]): string {
  if (!name) return tr("cardNameEmpty");
  const clash = name !== before?.name.trim() && cards.some((c) => same(c.name, name) && c.index !== before?.index);
  return clash ? tr("cardNameTaken") : "";
}

export function useCardForm(p: {
  dialog: CardDialog;
  api: CardsApi;
  /** The cards of the note now. */
  cards: CardEntry[];
  /** The card the dialog stands for, as the note has it now (undefined: gone). */
  current: (c: CardEntry) => CardEntry | undefined;
  onClose: () => void;
}) {
  const [before, setBefore] = useState<CardEntry | undefined>(p.dialog.kind === "edit" ? p.dialog.card : undefined);
  const [card, setCard] = useState<Card>(before ?? EMPTY);
  const [picked, setPicked] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<string>();
  /** The card is gone from the note: nothing can be saved. */
  const [gone, setGone] = useState(false);
  const { saved, committed, drop: dropPhoto, resolve } = useSavedPhoto(p.api);
  const latest = useRef(p);
  latest.current = p;

  const set = (patch: Partial<Card>) => {
    setCard({ ...card, ...patch });
    setMessage(undefined);
  };
  const pick = (f: File | null) => {
    if (saved.current?.file !== f) dropPhoto();
    setPicked(f);
    setMessage(undefined);
  };
  const name = card.name.trim();
  const nameHint = nameProblem(name, before, p.cards);
  const problem = numberProblem(card.type, card.number);

  /** Runs a write; a conflict loads the card again (the user's changes are not applied over what changed). */
  const run = async (task: () => Promise<CardResult | undefined>) => {
    setBusy(true);
    try {
      const r = await task();
      if (r === "ok") {
        committed.current = true;
        p.onClose();
      } else if (r === "conflict") {
        const now = before && latest.current.current(before);
        setBefore(now);
        setCard(now ?? card);
        setAsking(false);
        setGone(!now && !!before);
        setMessage(tr("cardsConflict"));
      } else if (r === "exists") setMessage(tr("cardNameTaken"));
      else if (r === "invalid") setMessage(tr("cardNameEmpty"));
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    run(async () => {
      const photo = await resolve(name, picked, card.photo);
      return photo === undefined ? undefined : p.api.onEdit({ kind: "save", card: { ...card, photo }, before });
    });
  const remove = () => run(() => (before ? p.api.onEdit({ kind: "remove", before }) : Promise.resolve(undefined)));
  const blocked = busy || gone || !!nameHint;
  return {
    before,
    card,
    picked,
    busy,
    asking,
    setAsking,
    message,
    problem,
    nameHint,
    blocked,
    gone,
    set,
    pick,
    save,
    remove,
    removePhoto: () => {
      pick(null);
      set({ photo: "" });
    },
  };
}
export type CardForm = ReturnType<typeof useCardForm>;
