// What the full screen of a card draws large (#238): barcode and QR code as SVG elements and the photo, sized by
// src/cardSize.ts. The class rz-kk-voll-zoom marks what can be zoomed (src/ui/useCardZoom.ts).
import { barcodeGeometry, type BarcodeModel } from "../barcode";
import { BAR_MODULES, barSize, pictureFit, qrSize, type Box } from "../cardSize";
import { qrGeometry, type QrModel } from "../qrModel";
import { useCardSize } from "./useCardSize";

/** Modules across, quiet zones included. */
export const barModules = (m: BarcodeModel) => barcodeGeometry(m).width;

/** The barcode as an SVG element (no markup string), black bars on white with the quiet zone the symbology needs. */
export function Bars(p: { model: BarcodeModel; label: string }) {
  const { ref, space } = useCardSize();
  const modules = barModules(p.model);
  const size = space && barSize({ ...space, modules });
  const height = size ? size.bar / size.module : BAR_MODULES;
  const { path } = barcodeGeometry(p.model, 0, height);
  return (
    <svg
      ref={ref}
      class="rz-kk-voll-code rz-kk-voll-zoom"
      viewBox={`0 0 ${modules} ${height}`}
      style={size ? { width: `${modules * size.module}px`, height: `${size.bar}px`, maxHeight: "none" } : undefined}
      data-modules={modules}
      role="img"
      aria-label={p.label}
      shape-rendering="crispEdges"
    >
      <title>{p.label}</title>
      <rect width={modules} height={height} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

/** The QR code as an SVG element: black modules on white with the quiet zone of four modules, square, as large as the screen allows. */
export function QrCode(p: { model: QrModel; label: string }) {
  const { ref, space } = useCardSize();
  const { width, path } = qrGeometry(p.model);
  const side = space && width * qrSize({ ...space, modules: width });
  return (
    <svg
      ref={ref}
      class="rz-kk-voll-qr rz-kk-voll-zoom"
      viewBox={`0 0 ${width} ${width}`}
      style={side ? { width: `${side}px` } : undefined}
      role="img"
      aria-label={p.label}
      shape-rendering="crispEdges"
    >
      <title>{p.label}</title>
      <rect width={width} height={width} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

/**
 * The photo; a portrait one is turned by 90 degrees (`turn`) where `landscape` (a phone or tablet held sideways), `box` is
 * the free area. The zoom always moves the box around the picture, which stays the same element turned or not: so the
 * picture loads once and no zoom is left on an element that stops being the zoomed one. It is not shown before its size is
 * known where it may have to be turned.
 */
export function Photo(p: {
  src: string;
  alt: string;
  picture: Box | null;
  box: Box | null;
  landscape: boolean;
  turn: 90 | -90;
  onSize: (size: Box) => void;
}) {
  const fit = p.picture && p.box ? pictureFit(p.picture, p.box, p.landscape) : null;
  const hidden = p.landscape && !p.picture;
  const px = (width: number, height: number) => ({ width: `${width}px`, height: `${height}px` });
  const turned = fit?.turned
    ? { ...px(fit.height, fit.width), transform: `translate(-50%, -50%) rotate(${p.turn}deg)` }
    : undefined;
  return (
    <div
      class={`rz-kk-voll-rahmen rz-kk-voll-zoom${fit ? " gemessen" : ""}${turned ? " rz-kk-voll-gedreht" : ""}`}
      style={fit ? px(fit.width, fit.height) : undefined}
    >
      <img
        class="rz-kk-voll-foto"
        style={turned ?? (hidden ? { visibility: "hidden" } : undefined)}
        src={p.src}
        alt={p.alt}
        draggable={false}
        onLoad={(e) => {
          const el = e.target as HTMLImageElement;
          p.onSize({ width: el.naturalWidth, height: el.naturalHeight });
        }}
        // A picture that cannot be read shows its text.
        onError={(e) => ((e.target as HTMLImageElement).style.visibility = "")}
      />
    </div>
  );
}
