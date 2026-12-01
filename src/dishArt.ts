// Built-in illustrations of dishes (ADR 0013, #267): one small, self-drawn picture per kind of dish (src/dishCategory.ts),
// used as the cover of a recipe saved from an AI idea when no picture could be made or found, instead of the grey cutlery
// icon. Flat shapes in the plugin's warm colors, 800 by 500 like the example recipe's cover (src/exampleCover.ts); the dish
// sits in the middle so a card that crops the picture still shows it. Static markup: no script, no links, no fonts, no
// third-party image. Pure, tests in tests/dishArt.test.ts.
import type { DishCategory } from "./dishCategory";

type Draw = () => string;

const circle = (cx: number, cy: number, r: number, fill: string, extra = "") =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" ${extra}/>`;
/** A leaf: a pointed oval of length `l` at a place, turned by `deg`. */
const leaf = (x: number, y: number, l: number, deg: number, fill: string) =>
  `<path d="M0 0c${l * 0.3}-${l * 0.38} ${l * 0.8}-${l * 0.38} ${l} 0-${l * 0.2} ${l * 0.38}-${l * 0.7} ${l * 0.38}-${l} 0z" fill="${fill}" transform="translate(${x} ${y}) rotate(${deg})"/>`;

/** A flat plate (or a bowl's rim) seen from above, with a soft shadow, in the middle of the picture. */
const plate = (inner = "#efe4d6") =>
  `<circle cx="408" cy="262" r="192" fill="#5b3a26" opacity=".12"/>${circle(400, 250, 182, "#fbf7f1", 'stroke="#e0d0bd" stroke-width="4"')}${circle(400, 250, 150, inner)}`;

const cutlery = () =>
  `<g fill="#d8cdc1" stroke="#b9aa9a" stroke-width="3"><rect x="92" y="150" width="14" height="210" rx="7"/><path d="M82 150h34v50c0 12-8 20-17 20s-17-8-17-20z"/><path d="M692 150c22 8 30 50 18 90l-4 120h-14l-4-120c-12-40-4-82 4-90z"/></g>`;

const soup: Draw = () =>
  `${plate()}${circle(400, 250, 138, "#e08a2c")}${circle(400, 250, 118, "#eba04a")}<path d="M400 250m-9 0a9 9 0 1 1 18 0a19 19 0 1 1-38 0a31 31 0 1 1 62 0a45 45 0 1 1-90 0" fill="none" stroke="#fbf1e2" stroke-width="9" stroke-linecap="round" opacity=".92"/>${leaf(430, 196, 54, -24, "#4f7a3a")}${leaf(352, 322, 48, 150, "#4f7a3a")}<g fill="#3b2a21"><circle cx="356" cy="214" r="3"/><circle cx="446" cy="262" r="2.5"/><circle cx="426" cy="318" r="3"/></g>${cutlery()}`;

const pasta: Draw = () => {
  const strands = [0, 1, 2, 3, 4, 5, 6]
    .map(
      (i) =>
        `<path d="M${300 + i * 6} ${240 + i * 9}c40-${58 - i * 5} 150-${60 - i * 6} 200-${i * 2}s-60 ${70 - i * 4}-150 ${52 - i * 3}-90-40-50-${52 - i}z" fill="none" stroke="${i % 2 ? "#e8c36a" : "#f0d27e"}" stroke-width="11" stroke-linecap="round"/>`,
    )
    .join("");
  return `${plate()}${strands}${circle(400, 232, 40, "#c93a24")}${circle(388, 220, 12, "#e8765b", 'opacity=".7"')}${leaf(396, 224, 46, -50, "#4f7a3a")}${leaf(404, 232, 40, 40, "#5a8a43")}<g fill="#3b2a21"><circle cx="352" cy="300" r="3"/><circle cx="458" cy="206" r="3"/></g>${cutlery()}`;
};

const salad: Draw = () => {
  const greens = [
    [320, 220, 90, -30, "#5a8a43"],
    [380, 170, 95, 10, "#4f7a3a"],
    [450, 200, 90, 55, "#6a9a4e"],
    [330, 290, 92, -80, "#4f7a3a"],
    [440, 300, 90, 120, "#5a8a43"],
    [400, 250, 80, 170, "#78a85a"],
  ] as const;
  return `${plate()}${greens.map(([x, y, l, d, f]) => leaf(x, y, l, d, f)).join("")}${circle(360, 250, 22, "#d1452c")}${circle(354, 244, 7, "#e8765b", 'opacity=".7"')}${circle(450, 270, 20, "#d1452c")}${circle(430, 200, 18, "#e8b830")}${circle(380, 310, 17, "#cfe3a0", 'stroke="#7aa05a" stroke-width="4"')}${circle(470, 220, 15, "#cfe3a0", 'stroke="#7aa05a" stroke-width="4"')}${cutlery()}`;
};

const baking: Draw = () =>
  `${plate()}${circle(400, 250, 122, "#c4834a")}${circle(400, 250, 108, "#a8612f")}${circle(400, 250, 92, "#f6e6cf", 'opacity=".95"')}<g stroke="#c4834a" stroke-width="5" stroke-linecap="round"><path d="M400 250V158"/><path d="M400 250l80 46"/><path d="M400 250l-80 46"/></g><g fill="#c93a2c"><circle cx="400" cy="190" r="12"/><circle cx="458" cy="274" r="12"/><circle cx="342" cy="274" r="12"/></g><g fill="#fff"><circle cx="372" cy="234" r="3"/><circle cx="430" cy="226" r="3"/><circle cx="420" cy="300" r="3"/><circle cx="376" cy="300" r="3"/></g>${leaf(400, 176, 26, -60, "#4f7a3a")}${cutlery()}`;

const bread: Draw = () =>
  `<ellipse cx="408" cy="300" rx="300" ry="170" fill="#5b3a26" opacity=".12"/><rect x="110" y="90" width="580" height="330" rx="44" fill="#c4834a"/><rect x="124" y="104" width="552" height="302" rx="34" fill="#d9a05b"/><ellipse cx="400" cy="258" rx="230" ry="112" fill="#b9732f"/><ellipse cx="400" cy="250" rx="224" ry="106" fill="#d6913f"/><g stroke="#f2d8a4" stroke-width="12" stroke-linecap="round"><path d="M300 200l40 100"/><path d="M380 190l40 120"/><path d="M460 200l40 100"/></g><g fill="#e8c27a"><circle cx="330" cy="215" r="3"/><circle cx="420" cy="320" r="3"/><circle cx="500" cy="290" r="3"/><circle cx="290" cy="290" r="3"/></g><g stroke="#e6c46a" stroke-width="5" stroke-linecap="round" fill="none"><path d="M610 110v70"/><path d="M610 130l-14-10M610 130l14-10M610 150l-14-10M610 150l14-10"/></g>`;

const meat: Draw = () =>
  `${plate()}<path d="M290 230c10-60 90-84 150-66 58 18 82 70 52 114-30 46-100 54-150 28-40-20-60-40-52-76z" fill="#6e3523"/><path d="M300 232c10-52 84-72 138-56 52 16 72 62 46 100-28 40-92 48-136 24-36-18-56-36-48-68z" fill="#9a4a30"/><g stroke="#5a2b1c" stroke-width="8" stroke-linecap="round"><path d="M330 214l80 60"/><path d="M372 192l90 66"/><path d="M312 252l60 44"/></g>${circle(480, 330, 30, "#e8c36a")}${circle(470, 322, 9, "#f6dc92")}${circle(335, 330, 12, "#5a8a43")}${circle(360, 345, 12, "#4f7a3a")}${circle(390, 355, 12, "#5a8a43")}<g stroke="#4f7a3a" stroke-width="6" stroke-linecap="round"><path d="M300 170l50-24"/><path d="M322 160l8-22M336 154l8-22M350 148l8-22"/></g>${cutlery()}`;

const fish: Draw = () =>
  `${plate()}<path d="M300 250c40-60 130-74 190-30l62-34v128l-62-34c-60 44-150 30-190-30z" fill="#9db4bf"/><path d="M308 250c40-48 122-60 176-24l56-26v100l-56-26c-54 36-136 24-176-24z" fill="#c4d3da"/><path d="M340 232c30-24 80-28 120-6" fill="none" stroke="#fbf7f1" stroke-width="8" stroke-linecap="round" opacity=".7"/><g fill="#8aa3ae" opacity=".8"><circle cx="380" cy="262" r="9"/><circle cx="412" cy="268" r="9"/><circle cx="444" cy="262" r="9"/><circle cx="396" cy="286" r="9"/><circle cx="428" cy="288" r="9"/></g>${circle(330, 243, 8, "#3b2a21")}${circle(332, 241, 2.5, "#fff")}<path d="M300 380a50 50 0 0 0 100 0z" fill="#f2c84a"/><path d="M310 380a40 40 0 0 0 80 0z" fill="#f8e08a"/><g stroke="#f2c84a" stroke-width="3"><path d="M350 380v30M330 380l8 28M370 380l-8 28"/></g>${leaf(470, 336, 40, -30, "#4f7a3a")}${leaf(486, 344, 36, 20, "#5a8a43")}${cutlery()}`;

const vegetables: Draw = () =>
  `${plate()}<g transform="translate(330 230) rotate(-30)"><path d="M0-12L130 0 0 12z" fill="#e8872c" transform="translate(-20 0)"/>${leaf(-22, 0, 36, 180, "#4f7a3a")}</g><g transform="translate(320 300) rotate(-15)"><path d="M0-12L120 0 0 12z" fill="#ee9a3c"/>${leaf(-2, 0, 34, 180, "#5a8a43")}</g><rect x="440" y="260" width="22" height="60" rx="9" fill="#a6c87a"/>${circle(450, 244, 30, "#4f7a3a")}${circle(420, 258, 24, "#5a8a43")}${circle(480, 258, 24, "#4f7a3a")}${circle(450, 226, 12, "#6a9a4e", 'opacity=".7"')}${circle(400, 190, 28, "#d1452c")}${circle(392, 182, 9, "#e8765b", 'opacity=".7"')}${leaf(400, 166, 26, -40, "#4f7a3a")}${circle(380, 342, 26, "#f6e6a8", 'stroke="#d9be6a" stroke-width="4"')}${circle(440, 330, 20, "#f6e6a8", 'stroke="#d9be6a" stroke-width="4"')}${cutlery()}`;

const dessert: Draw = () =>
  `${plate()}${circle(400, 250, 112, "#e6d3b8")}${circle(400, 250, 100, "#f6ead6")}${circle(400, 250, 70, "#8a4a2c")}${circle(400, 250, 58, "#a05a38")}<path d="M360 240c20-20 60-20 80 0" fill="none" stroke="#f6ead6" stroke-width="7" stroke-linecap="round" opacity=".8"/><g fill="#c92c46"><circle cx="400" cy="222" r="14"/><circle cx="420" cy="244" r="14"/><circle cx="380" cy="246" r="14"/></g><g fill="#e8657a" opacity=".7"><circle cx="395" cy="217" r="4"/><circle cx="415" cy="239" r="4"/><circle cx="375" cy="241" r="4"/></g>${leaf(400, 206, 36, -60, "#4f7a3a")}${leaf(404, 206, 32, -120, "#5a8a43")}<g fill="#c92c46"><circle cx="490" cy="330" r="10"/><circle cx="326" cy="178" r="10"/></g>${cutlery()}`;

const breakfast: Draw = () =>
  `${plate()}<path d="M330 205c-26 24-24 70 8 90 30 18 78 12 100-14 24-28 12-70-18-90-30-20-62-6-90 14z" fill="#fffdf8" stroke="#eadfcf" stroke-width="4"/>${circle(380, 250, 30, "#f2b632")}${circle(372, 242, 9, "#fadc84", 'opacity=".9"')}<g transform="translate(470 330) rotate(-12)"><rect x="-52" y="-46" width="104" height="92" rx="26" fill="#c4834a"/><rect x="-42" y="-36" width="84" height="72" rx="20" fill="#f2d8a4"/></g><path d="M300 330c20-14 40 14 60 0s40 14 60 0" fill="none" stroke="#b5432c" stroke-width="12" stroke-linecap="round"/>${leaf(440, 190, 40, -30, "#4f7a3a")}${cutlery()}`;

const standard: Draw = () =>
  `${plate()}${circle(400, 250, 100, "#f6ead6")}${circle(400, 250, 60, "#e8c9a0", 'opacity=".7"')}${leaf(400, 270, 70, -60, "#5a8a43")}${leaf(400, 270, 64, -120, "#4f7a3a")}${circle(446, 214, 14, "#d1452c")}${cutlery()}`;

const MOTIF: Record<DishCategory, [Draw, string]> = {
  soup: [soup, "#f1e1c9"],
  pasta: [pasta, "#f2e4cf"],
  salad: [salad, "#e9eadb"],
  baking: [baking, "#f1e0d2"],
  bread: [bread, "#eadfcc"],
  meat: [meat, "#ecdcd0"],
  fish: [fish, "#dfe6e6"],
  vegetables: [vegetables, "#e8e8d4"],
  dessert: [dessert, "#f0e0dc"],
  breakfast: [breakfast, "#f3e8cf"],
  default: [standard, "#efe3d3"],
};

/** The illustration of a kind of dish as SVG text, 800 by 500. */
export function dishSvg(category: DishCategory): string {
  const [draw, background] = MOTIF[category];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">\n<rect width="800" height="500" fill="${background}"/>\n${draw()}\n</svg>`;
}

/** The illustration as the bytes of a file, for the cover of a recipe (like src/exampleCover.ts). */
export function dishCover(category: DishCategory): { extension: "svg"; data: ArrayBuffer } {
  const bytes = new TextEncoder().encode(dishSvg(category));
  return { extension: "svg", data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}
