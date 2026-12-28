import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Obsidian's `button:hover` would turn buttons grey; src/plugin.css gives them back what they have at rest through
// --rz-bg / --rz-shadow (comment above the reset rule). A pragmatic check: every rule of a class used on a <button>
// that sets a background or shadow at rest follows the pattern.
const css = readFileSync(new URL("../src/plugin.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
// Limit: the button classes come from literal class attributes on <button> tags in src/ui/**/*.tsx. A class built from
// a variable, or a button outside src/ui, is not seen.
const sourceFiles = (d: URL): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sourceFiles(new URL(`${e.name}/`, d))
      : e.name.endsWith(".tsx")
        ? [fileURLToPath(new URL(e.name, d))]
        : [],
  );
const source = sourceFiles(new URL("../src/ui/", import.meta.url))
  .map((f) => readFileSync(f, "utf8"))
  .join("\n");

const RESET_SELECTOR =
  ".rz-root button.rz-root-reset, .rz-root button, .rz-root .rz-suche input, .rz-root .rz-ek-feld input";

/** Every rule of plugin.css (also inside @media), comments removed; `at` is the offset in `css`. */
const rules = [...css.matchAll(/(?<=^|[{}])\s*([^{}@]+)\{([^{}]*)\}/g)].map((m) => ({
  selector: m[1].trim(),
  body: m[2],
  at: m.index,
}));

/** Classes in the class attribute of the <button> tag itself, not of its children. */
const buttonClasses = new Set<string>();
for (const chunk of source.split("<button").slice(1)) {
  let depth = 0;
  let end = 0;
  for (; end < chunk.length; end++) {
    if (chunk[end] === "{") depth++;
    else if (chunk[end] === "}") depth--;
    else if (chunk[end] === ">" && depth === 0 && chunk[end - 1] !== "=") break;
  }
  const attr = /class=(\{[^\n]*|"[^"]*")/.exec(chunk.slice(0, end))?.[1] ?? "";
  for (const c of attr.matchAll(/(?<![\w-])(rz-[\w-]+)/g)) buttonClasses.add(c[1]);
}

describe("button styles in plugin.css", () => {
  it("find the button classes", () => {
    expect(buttonClasses.has("rz-knopf")).toBe(true);
    expect(buttonClasses.has("rz-karte")).toBe(true);
  });

  it("name background and shadow at rest in --rz-bg / --rz-shadow", () => {
    const bad: string[] = [];
    let withBackground = 0;
    for (const { selector, body } of rules) {
      if (/:(hover|active|focus|focus-visible|focus-within|disabled)\b/.test(selector)) continue;
      // The reset rule itself takes Obsidian's background and shadow away from every button (no background at all).
      if (selector.replace(/\s+/g, " ") === RESET_SELECTOR) continue;
      const last = selector.split(",").map((s) => s.trim().split(/\s+/).pop()!);
      const onButton = last.some(
        (s) => /(^|\W)button\b/.test(s) || [...s.matchAll(/\.(rz-[\w-]+)/g)].some((c) => buttonClasses.has(c[1])),
      );
      if (!onButton) continue;
      const bg = /(?:^|[\s;])background(?:-color)?:\s*([^;]+);/.exec(body);
      if (bg) withBackground++;
      if (bg && !/^var\(--rz-bg\)$/.test(bg[1].trim())) bad.push(`${selector}: background ${bg[1]}`);
      if (bg && !/--rz-bg:/.test(body)) bad.push(`${selector}: background without --rz-bg`);
      const shadow = /(?:^|[\s;])box-shadow:\s*([^;]+);/.exec(body);
      if (shadow && !/^var\(--rz-shadow\)$/.test(shadow[1].trim())) bad.push(`${selector}: box-shadow ${shadow[1]}`);
    }
    expect(withBackground).toBeGreaterThanOrEqual(8);
    expect(bad).toEqual([]);
  });
});

// What the directory scan flags in CSS (#177) must not come back, in the plugin and in the preview's imitation of
// Obsidian. The scan of 1.0.1 flagged the text-decoration longhands (line, style, thickness, color) and text-indent;
// the single-value shorthand text-decoration passed the scan of 1.0.0.
describe("constructs the directory scan flags", () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const skip = new Set(["node_modules", ".git", "coverage", "styles.css"]);
  const find = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      skip.has(e.name)
        ? []
        : e.isDirectory()
          ? find(join(d, e.name))
          : e.name.endsWith(".css")
            ? [join(d, e.name)]
            : [],
    );
  const files = find(root);
  const forbidden: [string, RegExp][] = [
    ["!important", /!\s*important/],
    ["the property all", /(^|[;{\s])all\s*:/],
    ["clip-path", /clip-path\s*:/],
    ["text-decoration longhands (use the shorthand text-decoration)", /text-decoration-[a-z]/],
    ["text-underline-*", /text-underline-/],
    ["text-indent", /text-indent\s*:/],
  ];
  for (const f of files) {
    const text = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [what, re] of forbidden) {
      it(`${f.slice(root.length)} has no ${what}`, () => {
        expect(re.test(text)).toBe(false);
      });
    }
  }
});

// Reduced motion shortens durations without !important, with a selector of four classes that comes late in the file.
// So no rule that sets a transition or animation may be more specific than that (0,4,0), and a rule after it must be less.
function specificity(selector: string): [number, number, number] {
  let s = selector.replace(/:where\([^)]*\)/g, "");
  s = s.replace(/:(is|not|has)\(([^)]*)\)/g, " $2 ");
  const ids = (s.match(/#[\w-]+/g) ?? []).length;
  const classes = (s.match(/\.[\w-]+|\[[^\]]*\]|(?<!:):(?!:)[\w-]+/g) ?? []).length;
  const elements = (s.replace(/\[[^\]]*\]/g, "").match(/(^|[\s>+~])[a-z][\w-]*|::[\w-]+/g) ?? []).length;
  return [ids, classes, elements];
}

describe("reduced motion", () => {
  const reduced = css.indexOf("@media (prefers-reduced-motion: reduce)");
  const REDUCED = ".rz-root.rz-root.rz-root.rz-root *";

  it("has the rule with four classes", () => {
    expect(reduced).toBeGreaterThan(0);
    expect(specificity(REDUCED)).toEqual([0, 4, 0]);
  });

  it("no own rule with a duration is more specific", () => {
    const bad: string[] = [];
    for (const { selector, body, at } of rules) {
      if (!/(^|[\s;])(animation|transition)(-duration)?\s*:/.test(body)) continue;
      if (selector.startsWith(".rz-root.rz-root.rz-root.rz-root")) continue;
      for (const one of selector.split(",")) {
        // Tuples compare from the left: ids, then classes, then elements. Equal is only fine for a rule before it.
        const own = specificity(one.trim());
        const order = own.findIndex((n, k) => n !== [0, 4, 0][k]);
        const more = order >= 0 ? own[order] > [0, 4, 0][order] : at > reduced;
        if (more) bad.push(one.trim());
      }
    }
    expect(bad).toEqual([]);
  });
});

// Obsidian's `.is-tablet button:not(.clickable-icon)` (0,2,1) sets a padding on every button (#185). It beats the reset
// (0,1,1) and own rules of one or two classes, so own rules of buttons name their padding in --rz-pad and one rule
// (at least 0,3,1, after the reset) applies it to all buttons and to the classes that set --rz-pad.
// Limit: the button classes are the literal ones on <button> tags in src/ui/**/*.tsx.
describe("button padding against Obsidian's tablet rule", () => {
  const apply = rules.find((r) => /(^|\n)\s*padding:\s*var\(--rz-pad\)/.test(r.body));
  const reset = rules.find((r) => r.selector.replace(/\s+/g, " ") === RESET_SELECTOR);
  const list = /^([^:]*?)\s*:is\((.*)\)$/s.exec(apply?.selector.replace(/\s+/g, " ") ?? "");
  // Split the :is() list at the commas outside parentheses.
  const alternatives: string[] = [];
  let depth = 0;
  let from = 0;
  const inner = list?.[2] ?? "";
  for (let i = 0; i <= inner.length; i++) {
    if (inner[i] === "(") depth++;
    else if (inner[i] === ")") depth--;
    else if (i === inner.length || (inner[i] === "," && depth === 0)) {
      alternatives.push(inner.slice(from, i).trim());
      from = i + 1;
    }
  }

  it("has the rule that applies --rz-pad, after the reset, with a specificity of at least (0,3,1)", () => {
    expect(buttonClasses.has("rz-knopf")).toBe(true);
    expect(apply).toBeDefined();
    expect(reset).toBeDefined();
    expect(list).not.toBeNull();
    expect(apply!.at).toBeGreaterThan(reset!.at);
    expect(alternatives).toContain("button:not(.clickable-icon)");
    // :is() counts as its most specific alternative.
    const prefix = specificity(list![1]);
    const top = alternatives
      .map((a) => specificity(a))
      .reduce((a, b) => (b[1] > a[1] || (b[1] === a[1] && b[2] > a[2]) ? b : a));
    const total = [prefix[0] + top[0], prefix[1] + top[1], prefix[2] + top[2]];
    expect(total[0]).toBe(0);
    expect(total[1] > 3 || (total[1] === 3 && total[2] >= 1)).toBe(true);
  });

  it("gives the buttons --rz-pad: 0 in the reset", () => {
    expect(reset!.body).toMatch(/--rz-pad:\s*0;/);
  });

  it("lists every class of a rule that sets --rz-pad", () => {
    const missing: string[] = [];
    let named = 0;
    for (const r of rules) {
      if (!/--rz-pad:/.test(r.body)) continue;
      named++;
      for (const one of r.selector.split(",")) {
        const last = one.trim().split(/\s+/).pop()!;
        if (/^button\b/.test(last)) continue;
        for (const c of last.matchAll(/\.(rz-[\w-]+)/g))
          if (!alternatives.includes(`.${c[1]}`)) missing.push(`.${c[1]}`);
      }
    }
    expect(named).toBeGreaterThanOrEqual(20);
    expect(missing).toEqual([]);
  });

  it("no rule of a button class sets padding directly (use --rz-pad)", () => {
    const bad: string[] = [];
    for (const r of rules) {
      if (r === reset || r === apply) continue;
      const last = r.selector.split(",").map((s) => s.trim().split(/\s+/).pop()!);
      const onButton = last.some(
        (s) => /(^|\W)button\b/.test(s) || [...s.matchAll(/\.(rz-[\w-]+)/g)].some((c) => buttonClasses.has(c[1])),
      );
      if (onButton && /(^|[\s;])padding(-[a-z]+)*\s*:/.test(r.body)) bad.push(r.selector.replace(/\s+/g, " "));
    }
    expect(bad).toEqual([]);
  });
});

// `.rz-root h1, h2, h3 { margin: 0; color: var(--k-tinte); letter-spacing: 0 }` (0,1,1) beats a bare
// heading class (0,1,0); the headings then lost their gap below and their muted colour, so a store heading sat flush on
// the first category (#266). Font weight is left out on purpose (see PR). Limit: classes come from literal class attributes on <h1>-<h3> and `Heading` in src/ui.
describe("heading classes", () => {
  const headingClasses = new Set<string>();
  for (const m of source.matchAll(/<(?:h[1-3]|Heading)\b[^>]*?class=(?:"([^"]*)"|\{`([^`]*)`\})/g))
    for (const c of (m[1] ?? m[2]).split(/\s+/)) if (c.startsWith("rz-")) headingClasses.add(c);

  it("keep their margin, colour and spacing against the .rz-root heading reset", () => {
    expect(headingClasses.size).toBeGreaterThanOrEqual(10);
    const reset = specificity(".rz-root h1");
    const bad: string[] = [];
    for (const r of rules) {
      if (!/(^|[\s;])(margin(-[a-z]+)?|color|letter-spacing)\s*:/.test(r.body)) continue;
      for (const one of r.selector.split(",")) {
        const last = one.trim().split(/\s+/).pop()!;
        if (![...last.matchAll(/\.(rz-[\w-]+)/g)].some((c) => headingClasses.has(c[1]))) continue;
        if (/^(h[1-3])\b/.test(last)) continue;
        const own = specificity(one.trim());
        if (own[0] === 0 && own[1] <= reset[1]) bad.push(one.trim());
      }
    }
    expect(bad).toEqual([]);
  });
});

// A recipe title on the shopping list can be an Instagram caption of 250 characters. The chip must be able to shrink
// and end in an ellipsis (the generic .rz-chip is `flex: none` and made the page scroll sideways), and the overview
// page clips what still sticks out without becoming a scroll container (that would end the sticky add field).
describe("long recipe titles on the shopping list", () => {
  const body = (selector: string) =>
    rules.find((r) => r.selector.split(",").some((s) => s.trim() === selector))?.body ?? "";

  it("lets the recipe chip shrink and end in an ellipsis", () => {
    const chip = body(".rz-root .rz-ek-rezept .rz-ek-chip");
    expect(chip).toMatch(/flex:\s*0 1 auto/);
    expect(chip).toMatch(/min-width:\s*0/);
    expect(chip).toMatch(/text-overflow:\s*ellipsis/);
    expect(chip).toMatch(/white-space:\s*nowrap/);
    expect(chip).toMatch(/overflow:\s*hidden/);
    for (const sel of [".rz-ek-rezept", ".rz-ek-chips"]) {
      expect(body(sel)).toMatch(/min-width:\s*0/);
      expect(body(sel)).toMatch(/max-width:\s*100%/);
    }
  });

  it("breaks a long name without spaces where the full name is read", () => {
    expect(body(".rz-ek-filter span")).toMatch(/overflow-wrap:\s*anywhere/);
    expect(body(".rz-ek-frage p")).toMatch(/overflow-wrap:\s*anywhere/);
  });

  it("clips the overview page sideways with clip, not hidden", () => {
    expect(body(".rz-uebersicht")).toMatch(/overflow-x:\s*clip/);
    expect(body(".rz-uebersicht")).not.toMatch(/overflow(-x)?:\s*hidden/);
  });
});

describe("the open list of a select box (#560)", () => {
  // Obsidian colors `.dropdown option` by its own theme; the plugin's mode can differ, so the options take the plugin's tokens.
  it("gives options and groups the plugin's surface and text colors, above Obsidian's .dropdown option", () => {
    for (const sel of [".rz-root select option", ".rz-root select optgroup"]) {
      const b = rules.find((r) => r.selector.split(",").some((s) => s.trim() === sel))?.body ?? "";
      expect(b).toMatch(/background-color:\s*var\(--k-flaeche\)/);
      expect(b).toMatch(/(^|[\s;])color:\s*var\(--k-tinte\)/);
      // Obsidian's ".dropdown option" is (0,1,1); ours must win without !important.
      const [i, c, e] = specificity(sel);
      expect(i * 10000 + c * 100 + e).toBeGreaterThan(0 * 10000 + 1 * 100 + 1);
    }
  });
});

// The full screen of a loyalty card (#701). No layout engine here, so the declarations are checked; the sizes are
// looked at in the preview and in `pnpm e2e`.
describe("the full screen of a card", () => {
  const body = (selector: string) => rules.find((r) => r.selector === selector)?.body ?? "";

  it("keeps clear of the notch with the measured side insets, like the other layers", () => {
    const layer = body(".rz-kk-voll");
    expect(layer).toContain("max(16px, var(--rz-rechts))");
    expect(layer).toContain("max(16px, var(--rz-links))");
    expect(layer).not.toMatch(/safe-area-inset-(left|right)/);
  });

  it("limits the QR code by the height the layer leaves for it, not by the height of the window", () => {
    expect(body(".rz-kk-voll-mitte")).toMatch(/container-type:\s*size/);
    expect(body(".rz-kk-voll-qr")).toMatch(/width:\s*min\(100%, var\(--rz-kk-qr-max\), 100cqh\)/);
    expect(body(".rz-kk-voll-qr")).not.toMatch(/\dv[hw]\b/);
  });

  it("keeps the barcode and its number inside the layer in landscape, so it never lies over the close button", () => {
    expect(body(".rz-kk-voll-code")).toMatch(/max-height:\s*calc\(100cqh - var\(--rz-kk-unter\)\)/);
  });
});
