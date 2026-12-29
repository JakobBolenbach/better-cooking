// A card full screen on white, for the cashier's scanner (issue #238, ADR 0012): the barcode large and centred with the number in
// clear text under it, or the photo, or "open the app". The colors are fixed (black on white) whatever the theme, because a scanner
// needs the contrast. A number that does not fit the type is shown large at once, with a small line saying why. Esc closes
// (src/ui/appKeyboard.ts); Tab stays inside and the focus goes back to the card that was tapped. Part of the UI from
// src/ui/cardsPage.tsx, without Obsidian. Code and photo can be zoomed (src/ui/useCardZoom.ts, #731).
import { useEffect, useRef, useState } from "preact/hooks";
import { LAYOUT_VARS, photoContent, pictureFit, type Box, type Content } from "../cardSize";
import { barModules, Bars, Photo, QrCode } from "./cardCode";
import { qrGeometry } from "../qrModel";
import { hasBoth, showCard, type CardProblem } from "../cardShow";
import type { Card } from "../cardsNote";
import { tr, type Key } from "../i18n";
import type { CardsApi } from "./cardsUi";
import { useFocusReturn, useFocusTrap } from "./useFocusReturn";
import { useCoverNativeChrome } from "./useCoverNativeChrome";
import { Icon } from "./icons";
import { useCardZoom } from "./useCardZoom";
import { useHeaderBeside, useMiddle } from "./useCardSize";

const REASON: Record<CardProblem, Key> = {
  "qr-long": "cardBadQrLong",
  empty: "cardBadEmpty",
  digits: "cardBadDigits",
  length: "cardBadLength",
  "check-digit": "cardBadCheck",
  charset: "cardBadCharset",
};
export const reasonText = (r: CardProblem): string => tr(REASON[r]);

/** What stands in the middle, for the place of the header. */
function contentOf(view: ReturnType<typeof showCard>, picture: Box | null, turned: boolean): Content {
  if (view.kind === "barcode") return { kind: "barcode", modules: barModules(view.model) };
  if (view.kind === "qr") return { kind: "qr", modules: qrGeometry(view.model).width };
  if (view.kind === "photo") return photoContent(picture, turned);
  return { kind: "text" };
}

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
  // The size belongs to its picture: a changed one is measured anew.
  const [loaded, setLoaded] = useState<{ url: string; size: Box } | null>(null);
  const picture = loaded && loaded.url === url ? loaded.size : null;
  const middle = useRef<HTMLDivElement>(null);
  const space = useMiddle(middle);
  // A computer screen cannot be turned: there a portrait photo stays upright.
  const sideways = p.api.mobile === true && space.landscape;
  const turned = !!picture && !!space.box && pictureFit(picture, space.box, sideways).turned;
  const beside = useHeaderBeside(root, contentOf(view, picture, turned));
  const zoomable = view.kind === "barcode" || view.kind === "qr" || (view.kind === "photo" && !!url);
  // Another card, number or photo, or a photo that is turned now or the other way, starts unzoomed.
  const shown = [p.card.name, p.card.type, p.card.number, view.kind, url, turned && space.turn];
  const zoom = useCardZoom(root, middle, JSON.stringify(shown));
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
        <div class="rz-kk-voll-tasten">
          {zoomable &&
            (zoom.zoomed ? (
              <button type="button" class="rz-kk-voll-ganz" aria-label={tr("cardZoomReset")} onClick={zoom.reset}>
                <Icon n="zurueck" large={26} />
              </button>
            ) : (
              <span class="rz-kk-voll-ganz-platz" />
            ))}
          <button type="button" class="rz-kk-voll-zu" ref={close} aria-label={tr("cardClose")} onClick={p.onClose}>
            <Icon n="x" large={26} />
          </button>
        </div>
      </header>
      <div class={zoomable ? "rz-kk-voll-mitte zoombar" : "rz-kk-voll-mitte"} ref={middle}>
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
            <Photo
              src={url}
              alt={p.card.name}
              picture={picture}
              {...space}
              landscape={sideways}
              onSize={(size) => setLoaded({ url, size })}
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
