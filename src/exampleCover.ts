// The cover image of the example recipe (#228): a small, self-drawn illustration of a bowl of tomato soup, shipped inside
// the plugin (no network, no third-party image). Flat shapes in the plugin's warm colors; the bowl sits in the middle,
// so a card that crops the picture to its own shape still shows it. Static markup: no script, no links, no fonts.
// Pure, tests in tests/exampleCover.test.ts.

/** The picture, 800 by 500 (the shape of a recipe card's cover). */
export const EXAMPLE_COVER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">
<defs><radialGradient id="s" cx="45%" cy="40%" r="65%"><stop offset="0" stop-color="#dc5a3c"/><stop offset="1" stop-color="#b13823"/></radialGradient></defs>
<rect width="800" height="500" fill="#efe3d3"/>
<g transform="translate(150 330) rotate(-16)"><rect x="-58" y="-48" width="116" height="100" rx="32" fill="#c4834a"/><rect x="-48" y="-38" width="96" height="80" rx="25" fill="#f2d8a4"/><ellipse cx="-14" cy="-8" rx="6" ry="4" fill="#e2bf82"/><ellipse cx="16" cy="12" rx="7" ry="4" fill="#e2bf82"/><ellipse cx="-6" cy="22" rx="4" ry="3" fill="#e2bf82"/></g>
<g transform="translate(176 128)"><circle r="34" fill="#d1452c"/><circle cx="-11" cy="-10" r="9" fill="#e8765b" opacity=".7"/><path d="M0-30l7-11 3 12 12-2-9 9 6 10-11-6-8 9-1-12-12-1 11-6z" fill="#4f7a3a"/></g>
<g fill="#5a8a43"><path d="M630 110c20-26 52-26 70-6-20 22-50 26-70 6z"/><path d="M664 150c4-30 30-46 56-38-4 28-30 44-56 38z"/><path d="M602 152c10-24 38-32 58-18-12 22-40 30-58 18z"/></g>
<circle cx="408" cy="262" r="192" fill="#5b3a26" opacity=".12"/>
<circle cx="400" cy="250" r="182" fill="#fbf7f1" stroke="#e0d0bd" stroke-width="4"/>
<circle cx="400" cy="250" r="150" fill="#efe4d6"/>
<circle cx="400" cy="250" r="138" fill="url(#s)"/>
<path d="M400 250m-9 0a9 9 0 1 1 18 0a19 19 0 1 1-38 0a31 31 0 1 1 62 0a45 45 0 1 1-90 0" fill="none" stroke="#f7eadc" stroke-width="9" stroke-linecap="round" opacity=".92"/>
<g fill="#4f7a3a"><path d="M430 196c18-16 46-14 58 0-14 14-42 16-58 0z" transform="rotate(-24 430 196)"/><path d="M352 322c14-14 38-12 48 0-12 12-36 14-48 0z" transform="rotate(150 376 322)"/></g>
<g fill="#3b2a21"><circle cx="356" cy="214" r="3"/><circle cx="446" cy="262" r="2.5"/><circle cx="378" cy="288" r="2.5"/><circle cx="426" cy="318" r="3"/><circle cx="332" cy="262" r="2.5"/></g>
<g fill="#e9a640" opacity=".85"><circle cx="452" cy="226" r="5"/><circle cx="342" cy="232" r="4"/><circle cx="458" cy="300" r="4"/></g>
<g transform="translate(652 372) rotate(38)"><ellipse rx="34" ry="22" fill="#d8cdc1" stroke="#b9aa9a" stroke-width="3"/><rect x="30" y="-6" width="130" height="12" rx="6" fill="#d8cdc1" stroke="#b9aa9a" stroke-width="3"/></g>
</svg>`;

/** The picture as the bytes of a file, for the cover of the example recipe. */
export function exampleCover(): { extension: string; data: ArrayBuffer } {
  const bytes = new TextEncoder().encode(EXAMPLE_COVER_SVG);
  return { extension: "svg", data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}
