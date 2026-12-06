// The state and the actions of the card dialog (issue #238): the fields, saving with compare and set, deleting, and the photo
// that is saved only when the card is. If the card changed in the note meanwhile, only the card the dialog compares with is
// loaded again (`mergeAfterConflict`): what the user typed stays, what they did not touch follows the note. A photo saved for a
// dialog that is then closed without saving is removed again (only a file this session made), never while a save is running.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { maxNumber, type Card, type CardEntry, type CardResult } from "../cardsNote";
import { numberProblem } from "../cardShow";
import { tr } from "../i18n";
import { readQrFromFile } from "../qrPixels";
import { sectionId } from "../noteSections";
import type { CardDialog, CardsApi } from "./cardsUi";

/** The message for a picture that gave no code. */
const READ_PROBLEM = {
  none: "cardReadQrNone",
  failed: "cardReadQrFailed",
  long: "cardReadQrLong",
  encoding: "cardReadQrEncoding",
  unchecked: "cardReadQrUnchecked",
} as const;

const EMPTY: Card = { name: "", number: "", type: "ean13", photo: "" };
const FIELDS = ["name", "number", "type", "photo"] as const;

/** The limit of the type when the number is longer than it (the type was changed after a long QR content was entered); 0: it fits. Nothing is cut silently. */
export const numberTooLong = (type: Card["type"], number: string): number =>
  number.trim().length > maxNumber(type) ? maxNumber(type) : 0;

/** After a conflict: a field the user changed keeps their text, one they did not change takes the value the note has now. */
export function mergeAfterConflict(card: Card, was: Card, now: Card): Card {
  const out = { ...card };
  for (const f of FIELDS) if (card[f] === was[f]) Object.assign(out, { [f]: now[f] });
  return out;
}

/** What is wrong with the name: empty, or another card of the note has it (a name that was not changed is left alone). */
export function nameProblem(name: string, before: CardEntry | undefined, cards: CardEntry[]): string {
  if (!name) return tr("cardNameEmpty");
  const clash =
    name !== before?.name.trim() &&
    cards.some((c) => sectionId(c.name) === sectionId(name) && c.index !== before?.index);
  return clash ? tr("cardNameTaken") : "";
}

/**
 * The photo this dialog saved for the picked file (reused when saving is tried again) and whether the card was written. `drop` gives
 * the photo back unless the card was written; while a save runs it waits for the result (`settle`).
 */
function useSavedPhoto(api: CardsApi) {
  const saved = useRef<{ file: File; target: string } | null>(null);
  const state = useRef({ committed: false, running: false, dropLater: false });
  const latest = useRef(api);
  latest.current = api;
  const drop = () => {
    if (state.current.running) state.current.dropLater = true;
    else if (saved.current && !state.current.committed) latest.current.onPhotoDrop(saved.current.target);
    if (!state.current.running) saved.current = null;
  };
  useEffect(() => () => drop(), []);
  /** The save is over: the photo goes if the dialog was closed meanwhile and the card was not written. */
  const settle = (written: boolean) => {
    state.current.running = false;
    state.current.committed = written;
    if (state.current.dropLater) {
      state.current.dropLater = false;
      drop();
    }
  };
  /** The link target for the card: the photo saved for the picked file (once, also when saving is tried again), else the one it has. */
  const resolve = async (name: string, file: File | null, now: string): Promise<string | undefined> => {
    if (!file) return now;
    if (saved.current?.file !== file) {
      const target = await latest.current.onPhoto(name, file);
      if (!target) return undefined;
      saved.current = { file, target };
    }
    return saved.current.target;
  };
  return { saved, state, drop, settle, resolve };
}

function useFields(init: CardEntry | undefined) {
  const [before, setBefore] = useState<CardEntry | undefined>(init);
  const [card, setCard] = useState<Card>(init ?? EMPTY);
  const [picked, setPicked] = useState<File | null>(null);
  const [message, setMessage] = useState<string>();
  /** A neutral line about the code read from a picture (the result, or that it is being read). */
  const [info, setInfo] = useState<string>();
  const set = (patch: Partial<Card>) => {
    setCard((c) => ({ ...c, ...patch }));
    setMessage(undefined);
    setInfo(undefined);
  };
  return { before, setBefore, card, setCard, picked, setPicked, message, setMessage, info, setInfo, set };
}

/** Picking another photo (or none) gives back the one saved for the file picked before. */
type Fields = ReturnType<typeof useFields>;
type Photo = ReturnType<typeof useSavedPhoto>;

function usePick(f: Fields, photo: Photo) {
  const pick = (file: File | null) => {
    if (photo.saved.current?.file !== file) photo.drop();
    f.setPicked(file);
    f.setMessage(undefined);
  };
  return {
    pick,
    removePhoto: () => {
      pick(null);
      f.set({ photo: "" });
    },
  };
}

/**
 * Reading a QR code from a picture (issue #413, ADR 0017): the text of the code becomes the number and the type "QR code", to be checked
 * before saving. A picture without a code, or one that cannot be read, says so and leaves the card as it is (the content can be typed).
 */
function useReadQr(f: Fields, api: CardsApi) {
  const [reading, setReading] = useState(false);
  const read = async (file: File | null) => {
    if (!file) return;
    setReading(true);
    f.setMessage(undefined);
    f.setInfo(tr("cardReadQrBusy"));
    try {
      const r = await (api.readQr ?? readQrFromFile)(file);
      if (r.ok) {
        f.setCard((c) => ({ ...c, number: r.text, type: "qr" }));
        f.setInfo(tr("cardReadQrDone"));
      } else {
        f.setInfo(undefined);
        f.setMessage(tr(READ_PROBLEM[r.reason]));
      }
    } finally {
      setReading(false);
    }
  };
  return { reading, read };
}

interface FormProps {
  dialog: CardDialog;
  api: CardsApi;
  /** The cards of the note now. */
  cards: CardEntry[];
  /** The card the dialog stands for, as the note has it now (undefined: gone). */
  current: (c: CardEntry) => CardEntry | undefined;
  onClose: () => void;
}

export function useCardForm(p: FormProps) {
  const f = useFields(p.dialog.kind === "edit" ? p.dialog.card : undefined);
  const photo = useSavedPhoto(p.api);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  /** The card is gone from the note: nothing can be saved. */
  const [gone, setGone] = useState(false);
  const latest = useRef(p);
  latest.current = p;
  const name = f.card.name.trim();
  const nameHint = nameProblem(name, f.before, p.cards);

  const answer = (r: CardResult | undefined) => {
    if (r === "ok") p.onClose();
    else if (r === "conflict") {
      const now = f.before && latest.current.current(f.before);
      if (now && f.before) f.setCard((c) => mergeAfterConflict(c, f.before!, now));
      f.setBefore(now);
      setAsking(false);
      setGone(!now && !!f.before);
      f.setMessage(tr("cardsConflict"));
    } else if (r === "exists") f.setMessage(tr("cardNameTaken"));
    else if (r === "invalid") f.setMessage(tr("cardNameEmpty"));
  };
  const run = async (task: () => Promise<CardResult | undefined>) => {
    setBusy(true);
    photo.state.current.running = true;
    let r: CardResult | undefined;
    try {
      r = await task();
    } finally {
      photo.settle(r === "ok");
      setBusy(false);
    }
    answer(r);
  };
  const save = () =>
    run(async () => {
      const link = await photo.resolve(name, f.picked, f.card.photo);
      return link === undefined
        ? undefined
        : p.api.onEdit({ kind: "save", card: { ...f.card, photo: link }, before: f.before });
    });
  const remove = () =>
    run(() => (f.before ? p.api.onEdit({ kind: "remove", before: f.before }) : Promise.resolve(undefined)));
  const { pick, removePhoto } = usePick(f, photo);
  const qr = useReadQr(f, p.api);
  // building a QR code only to test the text is slow for a long text; it is done when the type or the number changes, not on every key
  const problem = useMemo(() => numberProblem(f.card.type, f.card.number), [f.card.type, f.card.number]);
  const tooLong = numberTooLong(f.card.type, f.card.number);
  return {
    ...f,
    busy,
    asking,
    setAsking,
    gone,
    nameHint,
    problem,
    tooLong,
    blocked: busy || gone || !!nameHint || qr.reading || tooLong > 0,
    reading: qr.reading,
    readQr: qr.read,
    save,
    remove,
    pick,
    removePhoto,
  };
}
export type CardForm = ReturnType<typeof useCardForm>;
