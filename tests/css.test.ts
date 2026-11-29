import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Obsidian's `button:hover` would turn buttons grey; src/plugin.css gives them back what they have at rest through
// --rz-bg / --rz-shadow (comment above the reset rule). A pragmatic check: every rule of a class used on a <button>
// that sets a background or shadow at rest follows the pattern.
const css = readFileSync(new URL("../src/plugin.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const dir = new URL("../src/ui/", import.meta.url);
const source = readdirSync(dir)
  .filter((f) => f.endsWith(".tsx"))
  .map((f) => readFileSync(new URL(f, dir), "utf8"))
  .join("\n");

const RESET_SELECTOR =
  ".rz-root button.rz-root-reset, .rz-root button, .rz-root .rz-suche input, .rz-root .rz-ek-feld input";

const buttonClasses = new Set<string>();
for (const chunk of source.split("<button").slice(1)) {
  const end = chunk.indexOf("</button");
  const part = chunk.slice(0, end < 0 ? 600 : end);
  const attr = /class=(\{[^\n]*|"[^"]*")/.exec(part)?.[1] ?? "";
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
    for (const m of css.matchAll(/(^|[{}])\s*([^{}@]+)\{([^{}]*)\}/g)) {
      const selector = m[2].trim();
      const body = m[3];
      if (/:(hover|active|focus|focus-visible|focus-within)\b/.test(selector)) continue;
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
  const all = readFileSync(new URL("../src/plugin.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const reduced = all.indexOf("@media (prefers-reduced-motion: reduce)");
  const REDUCED = ".rz-root.rz-root.rz-root.rz-root *";

  it("has the rule with four classes", () => {
    expect(reduced).toBeGreaterThan(0);
    expect(specificity(REDUCED)).toEqual([0, 4, 0]);
  });

  it("no own rule with a duration is more specific", () => {
    const bad: string[] = [];
    for (const m of all.matchAll(/(^|[{}])\s*([^{}@]+)\{([^{}]*)\}/g)) {
      const at = m.index + m[1].length;
      const selector = m[2].trim();
      if (!/(^|[\s;])(animation|transition)(-duration)?\s*:/.test(m[3])) continue;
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
// (0,1,1) and own rules of one or two classes, so own button rules name their padding in --rz-pad and one rule
// (0,2,1, after the reset) applies it.
describe("button padding against Obsidian's tablet rule", () => {
  const rules = [...css.matchAll(/(?<=^|[{}])\s*([^{}@]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1].trim(),
    body: m[2],
    at: m.index,
  }));
  const apply = rules.find((r) => /(^|\n)\s*padding:\s*var\(--rz-pad\)/.test(r.body));
  const reset = rules.find((r) => r.selector.replace(/\s+/g, " ") === RESET_SELECTOR);

  // Classes on the <button> tag itself (not on children): a class on a button can also sit on a span (.rz-zutat).
  const onTag = new Set<string>();
  for (const chunk of source.split("<button").slice(1)) {
    let depth = 0;
    let end = 0;
    for (; end < chunk.length; end++) {
      if (chunk[end] === "{") depth++;
      else if (chunk[end] === "}") depth--;
      else if (chunk[end] === ">" && depth === 0 && chunk[end - 1] !== "=") break;
    }
    const attr = /class=(\{[^\n]*|"[^"]*")/.exec(chunk.slice(0, end))?.[1] ?? "";
    for (const c of attr.matchAll(/(?<![\w-])(rz-[\w-]+)/g)) onTag.add(c[1]);
  }
  const onSpan = new Set<string>(["rz-marke", "rz-zahl-klein", "rz-rund-zahl", "rz-karte-text", "rz-kugel-zahl"]);

  it("has the rule that applies --rz-pad, after the reset, at least as specific as Obsidian's (0,2,1)", () => {
    expect(onTag.has("rz-knopf")).toBe(true);
    expect(apply).toBeDefined();
    expect(reset).toBeDefined();
    expect(apply!.at).toBeGreaterThan(reset!.at);
    for (const one of apply!.selector.split(",")) {
      const [ids, classes, elements] = specificity(one.trim());
      expect(ids === 0 && (classes > 2 || (classes === 2 && elements >= 1))).toBe(true);
    }
    expect(apply!.selector).toContain("button:not(.clickable-icon)");
  });

  it("gives the buttons --rz-pad: 0 in the reset", () => {
    expect(reset!.body).toMatch(/--rz-pad:\s*0;/);
  });

  it("no rule of a button class sets padding directly (use --rz-pad)", () => {
    const bad: string[] = [];
    let named = 0;
    for (const r of rules) {
      if (r === reset || r === apply) continue;
      const last = r.selector.split(",").map((s) => s.trim().split(/\s+/).pop()!);
      const onButton = last.some(
        (s) =>
          /(^|\W)button\b/.test(s) ||
          [...s.matchAll(/\.(rz-[\w-]+)/g)].some((c) => onTag.has(c[1]) && !onSpan.has(c[1])),
      );
      if (!onButton) continue;
      if (/--rz-pad:/.test(r.body)) named++;
      if (/(^|[\s;])padding(-[a-z]+)*\s*:/.test(r.body)) bad.push(r.selector.replace(/\s+/g, " "));
    }
    expect(named).toBeGreaterThanOrEqual(20);
    expect(bad).toEqual([]);
  });
});
