// A card full screen on white, for the cashier's scanner (issue #238, ADR 0012): the barcode large and centred with the number in
// clear text under it, or the photo, or "open the app". The colors are fixed (black on white) whatever the theme, because a scanner
// needs the contrast. A number that does not fit the type is shown large at once, with a small line saying why. Esc closes
// (src/ui/appKeyboard.ts); Tab stays inside and the focus goes back to the card that was tapped. Part of the UI from
// src/ui/cardsPage.tsx, without Obsidian.
import { useEffect, useRef, useState } from "preact/hooks";
import { LAYOUT_VARS, type Content } from "../cardSize";
import { barModules, Bars, QrCode } from "./cardCode";
import { qrGeometry } from "../qrModel";
import { hasBoth, showCard, type CardProblem } from "../cardShow";
import type { Card } from "../cardsNote";
import { tr, type Key } from "../i18n";
import type { CardsApi } from "./cardsUi";
import { useFocusReturn, useFocusTrap } from "./useFocusReturn";
import { useCoverNativeChrome } from "./useCoverNativeChrome";
import { Icon } from "./icons";
import { useHeaderBeside } from "./useCardSize";

const REASON: Record<CardProblem, Key> = {
  "qr-long": "cardBadQrLong",
  empty: "cardBadEmpty",
  digits: "cardBadDigits",
  length: "cardBadLength",
  "check-digit": "cardBadCheck",
  charset: "cardBadCharset",
};
export const reasonText = (r: CardProblem): string => tr(REASON[r]);

/** What stands in the middle, for the place of the header; null while the size of a photo is not known. */
function contentOf(view: ReturnType<typeof showCard>, picture: Picture | null): Content | null {
  if (view.kind === "barcode") return { kind: "barcode", modules: barModules(view.model) };
  if (view.kind === "qr") return { kind: "qr", modules: qrGeometry(view.model).width };
  if (view.kind === "photo" && picture) return { kind: "photo", ...picture };
  return { kind: "text" };
}
type Picture = { width: number; height: number };

export function CardScreen(p: { card: Card; api: CardsApi; onClose: () => void }) {
  const [photo, setPhoto] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  // The trap first: its listener must be gone before the focus goes back to the opener (cleanups run in this order).
  useFocusTrap(root);
  useFocusReturn(root);
  useCoverNativeChrome(root);
  useEffect(() => {
    close.current?.focus({ preventScroll: true });
  }, []);
  const view = showCard(p.card, { photo });
  const url = view.kind === "photo" ? p.api.photoUrl(view.photo) : null;
  const [picture, setPicture] = useState<Picture | null>(null);
  const beside = useHeaderBeside(root, contentOf(view, picture));
  return (
    <div
      class={beside ? "rz-kk-voll quer" : "rz-kk-voll"}
      role="dialog"
      aria-modal="true"
      aria-label={p.card.name}
      ref={root}
      tabIndex={-1}
      style={LAYOUT_VARS}
    >
      <header class="rz-kk-voll-kopf">
        <h2 class="rz-kk-voll-name">{p.card.name}</h2>
        <button type="button" class="rz-kk-voll-zu" ref={close} aria-label={tr("cardClose")} onClick={p.onClose}>
          <Icon n="x" large={26} />
        </button>
      </header>
      <div class="rz-kk-voll-mitte">
        {view.kind === "barcode" && (
          <>
            <Bars model={view.model} label={p.card.name} />
            <p class="rz-kk-voll-nummer">{view.number}</p>
          </>
        )}
        {view.kind === "qr" && <QrCode model={view.model} label={p.card.name} />}
        {view.kind === "number" && <p class="rz-kk-voll-nummer gross">{view.number}</p>}
        {view.kind === "photo" &&
          (url ? (
            <img
              class="rz-kk-voll-foto"
              src={url}
              alt={p.card.name}
              onLoad={(e) => {
                const img = e.target as HTMLImageElement;
                setPicture({ width: img.naturalWidth, height: img.naturalHeight });
              }}
            />
          ) : (
            <p class="rz-kk-voll-text">{tr("cardPhotoMissing")}</p>
          ))}
        {view.kind === "app" && (
          <>
            <p class="rz-kk-voll-text gross">{tr("cardOpenApp", { name: p.card.name })}</p>
            <p class="rz-kk-voll-text">{tr("cardOpenAppHint")}</p>
          </>
        )}
        {view.kind === "empty" && <p class="rz-kk-voll-text">{tr("cardEmptyShow")}</p>}
        {view.kind === "invalid" && (
          <>
            <p class="rz-kk-voll-nummer gross">{view.number}</p>
            <p class="rz-kk-voll-text" role="status">
              {reasonText(view.reason)}
            </p>
          </>
        )}
      </div>
      {hasBoth(p.card) && (
        <footer class="rz-kk-voll-fuss">
          <button type="button" class="rz-kk-voll-knopf" onClick={() => setPhoto(!photo)}>
            {photo ? tr("cardShowBarcode") : tr("cardShowPhoto")}
          </button>
        </footer>
      )}
    </div>
  );
}
