// A card full screen on white, for the cashier's scanner (issue #238, ADR 0012): the barcode large and centred with the number in
// clear text under it, or the photo, or "open the app". The colors are fixed (black on white) whatever the theme, because a scanner
// needs the contrast. A number that does not fit the type is said so, with the offer to show the number only. Esc closes
// (src/ui/appKeyboard.ts). Part of the UI from src/ui/CardsPage.tsx, without Obsidian.
import { useEffect, useRef, useState } from "preact/hooks";
import { barcodeGeometry, type BarcodeModel, type BarcodeReason } from "../barcode";
import { hasBoth, showCard } from "../cardShow";
import type { Card } from "../cardsNote";
import { tr, type Key } from "../i18n";
import type { CardsApi } from "./cardsUi";
import { Icon } from "./icons";

const REASON: Record<BarcodeReason, Key> = {
  empty: "cardBadEmpty",
  digits: "cardBadDigits",
  length: "cardBadLength",
  "check-digit": "cardBadCheck",
  charset: "cardBadCharset",
};
export const reasonText = (r: BarcodeReason): string => tr(REASON[r]);

/** Height of the bars in modules: tall bars scan better than the usual proportion. */
const BAR_MODULES = 60;

/** The barcode as an SVG element (no markup string), black bars on white with the quiet zone the symbology needs. */
function Bars(p: { model: BarcodeModel; label: string }) {
  const { width, path } = barcodeGeometry(p.model, 0, BAR_MODULES);
  return (
    <svg
      class="rz-kartenvoll-code"
      viewBox={`0 0 ${width} ${BAR_MODULES}`}
      role="img"
      aria-label={p.label}
      shape-rendering="crispEdges"
    >
      <title>{p.label}</title>
      <rect width={width} height={BAR_MODULES} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

export function CardScreen(p: { card: Card; api: CardsApi; onClose: () => void }) {
  const [numberOnly, setNumberOnly] = useState(false);
  const [photo, setPhoto] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus({ preventScroll: true });
  }, []);
  const view = showCard(p.card, { numberOnly, photo });
  const url = view.kind === "photo" ? p.api.photoUrl(view.photo) : null;
  return (
    <div class="rz-kartenvoll" role="dialog" aria-modal="true" aria-label={p.card.name}>
      <header class="rz-kartenvoll-kopf">
        <h2 class="rz-kartenvoll-name">{p.card.name}</h2>
        <button type="button" class="rz-kartenvoll-zu" ref={close} aria-label={tr("cardClose")} onClick={p.onClose}>
          <Icon n="x" large={26} />
        </button>
      </header>
      <div class="rz-kartenvoll-mitte">
        {view.kind === "barcode" && (
          <>
            <Bars model={view.model} label={p.card.name} />
            <p class="rz-kartenvoll-nummer">{view.number}</p>
          </>
        )}
        {view.kind === "number" && <p class="rz-kartenvoll-nummer gross">{view.number}</p>}
        {view.kind === "photo" &&
          (url ? (
            <img class="rz-kartenvoll-foto" src={url} alt={p.card.name} />
          ) : (
            <p class="rz-kartenvoll-text">{tr("cardPhotoMissing")}</p>
          ))}
        {view.kind === "app" && (
          <>
            <p class="rz-kartenvoll-text gross">{tr("cardOpenApp", { name: p.card.name })}</p>
            <p class="rz-kartenvoll-text">{tr("cardOpenAppHint")}</p>
          </>
        )}
        {view.kind === "empty" && <p class="rz-kartenvoll-text">{tr("cardEmptyShow")}</p>}
        {view.kind === "invalid" && (
          <div class="rz-kartenvoll-fehler" role="alert">
            <p class="rz-kartenvoll-text">{reasonText(view.reason)}</p>
            <button type="button" class="rz-kartenvoll-knopf" onClick={() => setNumberOnly(true)}>
              {tr("cardNumberOnly")}
            </button>
          </div>
        )}
      </div>
      {hasBoth(p.card) && (
        <footer class="rz-kartenvoll-fuss">
          <button type="button" class="rz-kartenvoll-knopf" onClick={() => setPhoto(!photo)}>
            {photo ? tr("cardShowBarcode") : tr("cardShowPhoto")}
          </button>
        </footer>
      )}
    </div>
  );
}
