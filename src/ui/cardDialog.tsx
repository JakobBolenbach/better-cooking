// The dialog to add, change or delete a card (issue #238, ADR 0012): name, number, type and an optional photo. The photo
// is saved in the vault only when the card is saved. Written with compare and set: if the card changed in the note while the
// dialog was open, nothing is overwritten and the dialog says so. Part of the UI from src/ui/cardsPage.tsx, without Obsidian.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { CARD_TYPES, cardTypeLabel, type Card, type CardType } from "../cardsNote";
import { numberProblem } from "../cardShow";
import { language, tr, type Key } from "../i18n";
import { reasonText } from "./cardScreen";
import type { CardDialog, CardsApi } from "./cardsUi";
import { Icon } from "./icons";
import { Modal } from "./shared";

const TYPE_NAME: Record<CardType, Key> = {
  ean13: "cardTypeEan13",
  ean8: "cardTypeEan8",
  code128: "cardTypeCode128",
  app: "cardTypeApp",
};

const EMPTY: Card = { name: "", number: "", type: "ean13", photo: "" };

/** The photo of the dialog: the one in the note, or the one just picked (shown from the file itself, not saved yet). */
function PhotoField(p: {
  photo: string;
  picked: File | null;
  api: CardsApi;
  onPick: (f: File | null) => void;
  onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => (p.picked ? URL.createObjectURL(p.picked) : null), [p.picked]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const src = preview ?? (p.photo ? p.api.photoUrl(p.photo) : null);
  const has = !!(p.picked || p.photo);
  return (
    <div class="rz-feld">
      <span class="rz-feld-name">{tr("cardPhoto")}</span>
      {src && <img class="rz-karte-vorschau" src={src} alt="" />}
      {p.photo && !p.picked && !src && <p class="rz-leise">{tr("cardPhotoMissing")}</p>}
      {!has && <p class="rz-leise">{tr("cardPhotoNone")}</p>}
      {p.picked && <p class="rz-leise">{tr("cardPhotoPicked", { name: p.picked.name })}</p>}
      <input
        ref={input}
        type="file"
        accept="image/*"
        class="rz-karte-datei"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => p.onPick((e.target as HTMLInputElement).files?.[0] ?? null)}
      />
      <div class="rz-karte-fotoknoepfe">
        <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => input.current?.click()}>
          <Icon n="bild" large={14} />
          {has ? tr("cardPhotoChange") : tr("cardPhotoChoose")}
        </button>
        {has && (
          <button type="button" class="rz-knopf rz-knopf-klein" onClick={p.onRemove}>
            {tr("cardPhotoRemove")}
          </button>
        )}
      </div>
      <p class="rz-leise">{tr("cardPhotoNote")}</p>
    </div>
  );
}

export function CardDialogModal(p: { dialog: CardDialog; api: CardsApi; taken: string[]; onClose: () => void }) {
  const before = p.dialog.kind === "edit" ? p.dialog.card : undefined;
  const [card, setCard] = useState<Card>(before ?? EMPTY);
  const [picked, setPicked] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<string>();
  /** The note has another card by now: saving would overwrite it. */
  const [stale, setStale] = useState(false);
  const set = (patch: Partial<Card>) => {
    setCard({ ...card, ...patch });
    setMessage(undefined);
  };
  const name = card.name.trim();
  const clash = p.taken.some((t) => t.trim().toLowerCase() === name.toLowerCase() && t !== before?.name);
  const problem = numberProblem(card.type, card.number);
  const nameHint = !name ? tr("cardNameEmpty") : clash ? tr("cardNameTaken") : "";

  const run = async (task: () => Promise<"ok" | "conflict" | "exists" | "invalid" | undefined>) => {
    setBusy(true);
    try {
      const r = await task();
      if (r === "ok") p.onClose();
      else if (r === "conflict") {
        setStale(true);
        setMessage(tr("cardsConflict"));
      } else if (r === "exists") setMessage(tr("cardNameTaken"));
      else if (r === "invalid") setMessage(tr("cardNameEmpty"));
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    run(async () => {
      let photo = card.photo;
      if (picked) {
        const target = await p.api.onPhoto(name, picked);
        if (!target) return undefined;
        photo = target;
      }
      return p.api.onEdit({ kind: "save", card: { ...card, name, photo }, before });
    });
  const remove = () => run(() => p.api.onEdit({ kind: "remove", name: before!.name, before }));
  const submit = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || e.isComposing || busy || stale || nameHint) return;
    e.preventDefault();
    void save();
  };
  const footer = asking ? (
    <>
      <button type="button" class="rz-knopf" disabled={busy} onClick={() => setAsking(false)}>
        {tr("cancel")}
      </button>
      <button type="button" class="rz-knopf rz-knopf-haupt" disabled={busy} onClick={() => void remove()}>
        {tr("cardsRemoveYes")}
      </button>
    </>
  ) : (
    <>
      {before && (
        <button type="button" class="rz-knopf rz-karte-loeschen" disabled={busy} onClick={() => setAsking(true)}>
          <Icon n="papierkorb" large={14} />
          {tr("cardsRemove")}
        </button>
      )}
      <button type="button" class="rz-knopf" onClick={p.onClose}>
        {tr("cancel")}
      </button>
      <button
        type="button"
        class="rz-knopf rz-knopf-haupt"
        disabled={busy || stale || !!nameHint}
        onClick={() => void save()}
      >
        {tr("cardSave")}
      </button>
    </>
  );
  return (
    <Modal
      title={before ? tr("cardsEditTitle") : tr("cardsAddTitle")}
      onCloseView={p.onClose}
      id="rz-karte-titel"
      footer={footer}
    >
      {asking && before ? (
        <p class="rz-hinweis rz-hinweis-warn">{tr("cardsRemoveAsk", { name: before.name })}</p>
      ) : (
        <div class="rz-karte-felder">
          <label class="rz-feld">
            <span class="rz-feld-name">{tr("cardName")}</span>
            <input
              type="text"
              value={card.name}
              maxLength={80}
              placeholder={tr("cardNamePlaceholder")}
              autocomplete="off"
              onInput={(e) => set({ name: (e.target as HTMLInputElement).value })}
              onKeyDown={submit}
            />
          </label>
          {nameHint && card.name && <p class="rz-hinweis rz-hinweis-warn">{nameHint}</p>}
          <label class="rz-feld">
            <span class="rz-feld-name">{tr("cardType")}</span>
            <select
              value={card.type}
              onChange={(e) => set({ type: (e.target as HTMLSelectElement).value as Card["type"] })}
            >
              {CARD_TYPES.map((t) => (
                <option key={t} value={t}>
                  {tr(TYPE_NAME[t])}
                </option>
              ))}
              <option value="">{tr("cardTypeNone")}</option>
            </select>
          </label>
          <label class="rz-feld">
            <span class="rz-feld-name">{tr("cardNumber")}</span>
            <input
              type="text"
              value={card.number}
              maxLength={64}
              inputMode={card.type === "ean13" || card.type === "ean8" ? "numeric" : "text"}
              autocomplete="off"
              aria-describedby="rz-karte-nummer-hinweis"
              onInput={(e) => set({ number: (e.target as HTMLInputElement).value })}
              onKeyDown={submit}
            />
            <span id="rz-karte-nummer-hinweis" class="rz-leise">
              {tr("cardNumberHint")}
            </span>
          </label>
          {problem && card.number.trim() && (
            <p class="rz-hinweis rz-hinweis-warn">
              <Icon n="warnung" large={16} />
              {tr("cardNumberBad", {
                type: card.type ? cardTypeLabel(card.type, language()) : "",
                why: reasonText(problem),
              })}
            </p>
          )}
          <PhotoField
            photo={card.photo}
            picked={picked}
            api={p.api}
            onPick={(f) => {
              setPicked(f);
              setMessage(undefined);
            }}
            onRemove={() => {
              setPicked(null);
              set({ photo: "" });
            }}
          />
        </div>
      )}
      {message && (
        <p class="rz-hinweis rz-hinweis-warn" role="alert">
          <Icon n="warnung" large={16} />
          {message}
        </p>
      )}
    </Modal>
  );
}
