// The fields of the card dialog (issue #238): name, type, number and the optional photo. Part of the UI from
// src/ui/cardDialog.tsx, without Obsidian.
import { useEffect, useMemo, useRef } from "preact/hooks";
import { CARD_TYPES, cardTypeLabel, maxNumber, type Card, type CardType } from "../cardsNote";
import { language, tr, type Key } from "../i18n";
import type { CardForm } from "./cardForm";
import { reasonText } from "./cardScreen";
import type { CardsApi } from "./cardsUi";
import { Icon } from "./icons";

const TYPE_NAME: Record<CardType, Key> = {
  ean13: "cardTypeEan13",
  ean8: "cardTypeEan8",
  code128: "cardTypeCode128",
  qr: "cardTypeQr",
  app: "cardTypeApp",
};

/** The photo: the one in the note, or the one just picked (shown from the file itself, not saved yet). */
function PhotoField(p: { form: CardForm; api: CardsApi }) {
  const { card, picked } = p.form;
  const input = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => (picked ? URL.createObjectURL(picked) : null), [picked]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const src = preview ?? (card.photo ? p.api.photoUrl(card.photo) : null);
  const has = !!(picked || card.photo);
  return (
    <div class="rz-feld">
      <span class="rz-feld-name">{tr("cardPhoto")}</span>
      {src && <img class="rz-kk-vorschau" src={src} alt="" />}
      {card.photo && !picked && !src && <p class="rz-leise">{tr("cardPhotoMissing")}</p>}
      {!has && <p class="rz-leise">{tr("cardPhotoNone")}</p>}
      {picked && <p class="rz-leise">{tr("cardPhotoPicked", { name: picked.name })}</p>}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        class="rz-kk-datei"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => p.form.pick((e.target as HTMLInputElement).files?.[0] ?? null)}
      />
      <div class="rz-kk-fotoknoepfe">
        <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => input.current?.click()}>
          <Icon n="bild" large={14} />
          {has ? tr("cardPhotoChange") : tr("cardPhotoChoose")}
        </button>
        {has && (
          <button type="button" class="rz-knopf rz-knopf-klein" onClick={p.form.removePhoto}>
            {tr("cardPhotoRemove")}
          </button>
        )}
      </div>
      <p class="rz-leise">{tr("cardPhotoNote")}</p>
    </div>
  );
}

/** Reading the content of a QR code out of a picked picture (a photo or a screenshot); the file is read in memory and not saved. */
function ReadQrField(p: { form: CardForm }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div class="rz-feld">
      <input
        ref={input}
        type="file"
        accept="image/*"
        class="rz-kk-datei"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const el = e.target as HTMLInputElement;
          const file = el.files?.[0] ?? null;
          el.value = "";
          void p.form.readQr(file);
        }}
      />
      <div class="rz-kk-fotoknoepfe">
        <button
          type="button"
          class="rz-knopf rz-knopf-klein"
          disabled={p.form.reading}
          onClick={() => input.current?.click()}
        >
          <Icon n="bild" large={14} />
          {tr("cardReadQr")}
        </button>
      </div>
      {p.form.info && (
        <p class="rz-leise" role="status">
          {p.form.info}
        </p>
      )}
      <p class="rz-leise">{tr("cardReadQrNote")}</p>
    </div>
  );
}

export function CardFields(p: { form: CardForm; api: CardsApi; onEnter: (e: KeyboardEvent) => void }) {
  const { form } = p;
  const { card } = form;
  const text = (key: "name" | "number", e: Event) => form.set({ [key]: (e.target as HTMLInputElement).value });
  const numeric = card.type === "ean13" || card.type === "ean8";
  return (
    <div class="rz-kk-felder">
      <label class="rz-feld">
        <span class="rz-feld-name">{tr("cardName")}</span>
        <input
          type="text"
          value={card.name}
          maxLength={80}
          placeholder={tr("cardNamePlaceholder")}
          autocomplete="off"
          onInput={(e) => text("name", e)}
          onKeyDown={p.onEnter}
        />
      </label>
      {form.nameHint && card.name && <p class="rz-hinweis rz-hinweis-warn">{form.nameHint}</p>}
      <label class="rz-feld">
        <span class="rz-feld-name">{tr("cardType")}</span>
        <select
          class="dropdown"
          value={card.type}
          onChange={(e) => form.set({ type: (e.target as HTMLSelectElement).value as Card["type"] })}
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
          maxLength={maxNumber(card.type)}
          inputMode={numeric ? "numeric" : "text"}
          autocomplete="off"
          aria-describedby="rz-kk-nummer-hinweis"
          onInput={(e) => text("number", e)}
          onKeyDown={p.onEnter}
        />
        <span id="rz-kk-nummer-hinweis" class="rz-leise">
          {tr(card.type === "qr" ? "cardNumberHintQr" : "cardNumberHint")}
        </span>
      </label>
      {form.tooLong > 0 && (
        <p class="rz-hinweis rz-hinweis-warn" role="alert">
          <Icon n="warnung" large={16} />
          {tr("cardNumberLong", { max: String(form.tooLong) })}
        </p>
      )}
      <ReadQrField form={form} />
      {form.problem && card.number.trim() && (
        <p class="rz-hinweis rz-hinweis-warn">
          <Icon n="warnung" large={16} />
          {tr("cardNumberBad", {
            type: card.type ? cardTypeLabel(card.type, language()) : "",
            why: reasonText(form.problem),
          })}
        </p>
      )}
      <PhotoField form={form} api={p.api} />
    </div>
  );
}
