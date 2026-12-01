import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readMarkers } from "../src/evidenceMarkers";
import { MAX_STEPS, MAX_TEXT, MAX_WHY, evidenceCheck } from "../src/videoEvidence";

const step = (o: object) => ({ text: "Teig kneten.", kind: "seen", at: "0:12", ...o });
const check = (steps: unknown[], durationSec = 60, lang: "de" | "en" = "de") =>
  evidenceCheck({ steps }, { durationSec, lang });

describe("evidenceCheck", () => {
  it("seen and heard steps with a valid timestamp get a video marker", () => {
    const r = check([step({}), step({ kind: "heard", at: "0:59" })]);
    expect(r.steps).toEqual(["Teig kneten. (Video 0:12)", "Teig kneten. (Video 0:59)"]);
    expect(r.counts).toEqual({ total: 2, assumed: 0, seen: 1, heard: 1, dropped: 0 });
    expect(r.durationSec).toBe(60);
  });

  it("a timestamp is normalised", () => {
    expect(check([step({ at: "00:05" })], 600).steps[0]).toBe("Teig kneten. (Video 0:05)");
  });

  it("a timestamp outside the video, a bad one or none makes an assumption in the plugin's words", () => {
    const r = check([step({ at: "0:31" }), step({ at: "x" }), step({ at: undefined })], 30);
    expect(r.counts).toMatchObject({ total: 3, assumed: 3, seen: 0 });
    for (const s of r.steps) expect(s).toBe("Teig kneten. (Annahme: Zeitangabe fehlt oder passt nicht zum Video)");
  });

  it("a downgraded step never uses the AI's reason", () => {
    const r = check([step({ at: "9:00", why: "es war eindeutig zu sehen" })], 30, "en");
    expect(r.steps[0]).toBe("Teig kneten. (Assumption: timestamp missing or outside the video)");
  });

  it("the end of the video is inside", () => {
    expect(check([step({})], 12).counts.seen).toBe(1);
  });

  it("without a duration every step is an assumption (the JSON cannot bring one)", () => {
    for (const d of [undefined, 0, -5, NaN, Infinity, "60" as unknown as number, null as unknown as number]) {
      const r = evidenceCheck({ steps: [step({}), step({ kind: "heard" })] }, { durationSec: d });
      expect(r.counts).toMatchObject({ assumed: 2, seen: 0, heard: 0 });
      expect(r.durationSec).toBeNull();
    }
    const r = evidenceCheck({ durationSec: 600, steps: [step({})] });
    expect(r.counts.assumed).toBe(1);
    expect(r.durationSec).toBeNull();
  });

  it("an assumed step keeps its reason, in the note language", () => {
    const s = { text: "Backen.", kind: "assumed", why: "Zeit fehlt" };
    expect(check([s]).steps[0]).toBe("Backen. (Annahme: Zeit fehlt)");
    expect(check([s], 60, "en").steps[0]).toBe("Backen. (Assumption: Zeit fehlt)");
    expect(check([{ text: "Bake.", kind: "assumed" }], 60, "en").steps[0]).toBe(
      "Bake. (Assumption: not shown in the video)",
    );
  });

  it("an assumed step never gets a video marker, whatever it carries", () => {
    const r = check([step({ kind: "assumed", at: "0:10" })]);
    expect(r.steps[0]).toMatch(/\(Annahme: /);
    expect(r.counts.assumed).toBe(1);
  });

  it("unknown kinds are assumptions", () => {
    expect(check([step({ kind: "SEEN" }), step({ kind: 7 })]).counts.assumed).toBe(2);
  });

  it("a title becomes the bold title, the text follows", () => {
    expect(check([step({ title: "**Kneten (5 Min.):**", text: "Teig kneten." })]).steps[0]).toBe(
      "**Kneten (5 Min.):** Teig kneten. (Video 0:12)",
    );
  });

  describe("safe at the start of `N. <step>`", () => {
    const starts = [
      "# Servieren",
      "> Zitat",
      "~~~",
      "1. Eins",
      "2) Zwei",
      "- Punkt",
      "[ ] Box",
      "| a | b |",
      "---",
      "+ plus",
      "![[x]]",
    ];
    for (const s of starts) {
      it(`text "${s}"`, () => {
        const [line] = check([{ text: s, kind: "assumed", why: "x" }]).steps;
        // What the routine writes: after "N. " nothing may read as a heading, quote, list, box, table, fence or rule.
        expect(line).not.toMatch(/^(#|>|\||`|~|=|-|\+|\d+[.)]\s|\[[ xX/-]\]\s|!\[\[)/);
        expect(line).not.toMatch(/^\*(?!\*)/);
      });
    }

    it("a number, marker or box the AI added is taken off, the text is what is left", () => {
      expect(check([{ text: "1. Teig kneten", kind: "assumed", why: "x" }]).steps[0]).toBe("Teig kneten (Annahme: x)");
      expect(check([{ text: "- [ ] 2) Backen", kind: "assumed", why: "x" }]).steps[0]).toBe("Backen (Annahme: x)");
    });

    it("what stays a start is escaped by the one rule", () => {
      expect(check([{ text: "# Servieren", kind: "assumed", why: "x" }]).steps[0]).toBe("\\# Servieren (Annahme: x)");
      expect(check([{ text: "---", kind: "assumed", why: "x" }]).steps[0]).toBe("\\--- (Annahme: x)");
    });

    it("a title and a text that starts with such a character", () => {
      expect(check([{ title: "# Titel", text: "# Text", kind: "assumed", why: "x" }]).steps[0]).toBe(
        "**# Titel:** # Text (Annahme: x)",
      );
    });
  });

  it("markers the AI put into the text, title or reason cannot forge evidence", () => {
    const r = check([
      { text: "Ofen an (Video 0:03) (Annahme: egal)", kind: "assumed", why: "Grund (Video 0:04) (mit Klammer)" },
      { text: "Backen (Video 0:01)", kind: "seen", at: "0:50" },
      { title: "Titel (Video 0:09)", text: "Text", kind: "assumed" },
    ]);
    expect(r.steps[0]).toBe("Ofen an (Annahme: Grund mit Klammer)");
    expect(readMarkers(r.steps[0]).videoSec).toBeUndefined();
    expect(r.steps[1]).toBe("Backen (Video 0:50)");
    expect(r.steps[2]).toBe("**Titel:** Text (Annahme: nicht im Video belegt)");
  });

  it("a marker split by a line break, a tab, a no-break space, an invisible character or by itself is removed", () => {
    for (const forged of [
      "(Video\n0:03)",
      "(Video\t0:03)",
      "(Video 0:03)",
      "(Vi​deo 0:03)",
      "(Video  0:03)",
      "(Anna\nhme: x)",
      "(Annahme:\t\nx)",
      "(Vid(Video 0:01)eo 0:03)",
      "(Annah(Annahme)me)",
    ]) {
      const r = check([{ text: `Ofen an ${forged}`, kind: "assumed", why: `a ${forged}` }]);
      const m = readMarkers(r.steps[0]);
      expect(m.videoSec).toBeUndefined();
      expect(r.steps[0].match(/\((?:Video|Annahme)/g)).toHaveLength(1);
      expect(r.steps[0].startsWith("Ofen an")).toBe(true);
    }
  });

  it("a marker as glue between pieces of text cannot be turned into what it kept apart", () => {
    const glued: [string, RegExp][] = [
      ["<(Video 0:01)iframe src=x>", /<iframe/],
      ["%(Annahme)%", /%%/],
      ["a:(Video 0:01): b", /::/],
      ["obsidian(Annahme)://open", /obsidian:/],
      ["[(Video 0:01)[x]( Annahme)]", /\[\[/],
      ["`(Annahme)`dv", /``/],
    ];
    for (const [g, bad] of glued) {
      for (const field of ["text", "title", "why"]) {
        const e = { text: "Ofen", kind: "assumed", why: "x", [field]: g };
        const [line] = check([e]).steps;
        expect(line, `${field}: ${g}`).not.toMatch(bad);
        expect(line.match(/\((?:Video|Annahme)/g), `${field}: ${g}`).toHaveLength(1);
      }
    }
  });

  it("stars inside a glued marker are taken out first, so nothing is left to join afterwards", () => {
    const hostile = [
      "<(Vid*eo 0:01)iframe src=x>",
      "%(Annah*me)%",
      "a:(Vid*eo 0:01): b",
      "obsidian(Annah*me)://open",
      "[(Vid*eo 0:01)[x]( Annahme)]",
      "![(Annah*me)[x]]",
      "javascript(Video 0:01):alert(1)",
      "`(Annahme)`x",
      "key(Vid*eo 0:01):: v",
    ];
    const forbidden = [/<[a-z!/?%]/i, /%%/, /::/, /\[\[/, /\b(obsidian|javascript|vbscript|data|file):/i];
    for (const g of hostile)
      for (const field of ["text", "title", "why"])
        for (const kind of ["assumed", "seen"]) {
          const [line] = check([{ text: "Ofen", kind, at: "9:00", why: "x", [field]: g }]).steps;
          for (const bad of forbidden) expect(line, `${field}/${kind}: ${g}`).not.toMatch(bad);
          expect(line.match(/\((?:Video|Annahme)/g), `${field}: ${g}`).toHaveLength(1);
        }
  });

  it("a title that falls together into a marker once its stars are gone is cleaned again", () => {
    const [line] = check([{ title: "(Vid*eo 0:01)", text: "Ofen", kind: "assumed", why: "x" }]).steps;
    expect(line).toBe("Ofen (Annahme: x)");
  });

  it("a bold title at the start of the text becomes the title", () => {
    expect(check([step({ text: "**Kneten (5 Min.):** Teig kneten." })]).steps[0]).toBe(
      "**Kneten (5 Min.):** Teig kneten. (Video 0:12)",
    );
    expect(check([step({ text: "**Kneten**: Teig kneten." })]).steps[0]).toBe("**Kneten:** Teig kneten. (Video 0:12)");
    expect(check([step({ title: "Eigener", text: "**Kneten:** Teig." })]).steps[0]).toBe(
      "**Eigener:** **Kneten:** Teig. (Video 0:12)",
    );
    expect(check([step({ text: "**Nur fett**" })]).steps[0]).toBe("\\**Nur fett** (Video 0:12)");
  });

  it("one marker per line, always at the end", () => {
    for (const s of check([step({}), step({ kind: "assumed", why: "a" })]).steps)
      expect(s.match(/\((?:Video|Annahme)/g)).toHaveLength(1);
  });

  it("defuses the text: no embeds, links, code, comments, HTML, fields, line breaks", () => {
    const hostile = "![[geheim]] [x](obsidian://open) `dv` %% c %% <script>x</script> key:: v\n# Heading\r\n- item";
    const [line] = check([{ text: hostile, kind: "assumed", why: hostile }]).steps;
    expect(line).not.toMatch(/[\r\n]/);
    expect(line).not.toContain("[[");
    expect(line).not.toContain("](");
    expect(line).not.toContain("`dv`");
    expect(line).not.toContain("%%");
    expect(line).not.toContain("<script");
    expect(line).not.toContain("::");
    expect(line).not.toMatch(/obsidian:/);
  });

  it("caps lengths and the number of steps", () => {
    const r = check([{ text: "a".repeat(MAX_TEXT * 5), kind: "assumed", why: "b".repeat(MAX_WHY * 5) }]);
    expect(readMarkers(r.steps[0]).why).toHaveLength(MAX_WHY);
    expect(r.steps[0].length).toBeLessThanOrEqual(MAX_TEXT + MAX_WHY + 20);
    const many = check(Array.from({ length: MAX_STEPS + 20 }, () => step({})));
    expect(many.counts).toMatchObject({ total: MAX_STEPS, dropped: 20 });
  });

  it("a cut never ends on half of a surrogate pair", () => {
    const r = check([{ text: "😀".repeat(MAX_TEXT), kind: "assumed", why: "😀".repeat(MAX_WHY) }]);
    expect(r.steps[0]).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
    expect(r.steps[0]).not.toMatch(/(?<![\ud800-\udbff])[\udc00-\udfff]/);
  });

  it("long runs of white space stay cheap", () => {
    const t0 = Date.now();
    check([{ text: "a" + " ".repeat(200000) + "b", kind: "assumed", why: "(Annahme:" + " \t".repeat(100000) }]);
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it("drops entries that are no object or have no text", () => {
    const r = check([
      null,
      5,
      "x",
      [],
      { kind: "seen", at: "0:01" },
      { text: 5 },
      { text: "  " },
      { text: "1. " },
      step({}),
    ]);
    expect(r.counts).toMatchObject({ total: 1, dropped: 8 });
  });

  it("rejects anything that is not the schema without throwing", () => {
    for (const bad of [null, undefined, 5, "x", [], {}, { steps: "x" }, { steps: {} }]) {
      expect(evidenceCheck(bad)).toEqual({
        steps: [],
        counts: { total: 0, assumed: 0, seen: 0, heard: 0, dropped: 0 },
        durationSec: null,
      });
    }
  });

  it("is not fooled by prototype keys", () => {
    const r = evidenceCheck(
      JSON.parse(
        '{"steps":[{"text":"x","kind":"seen","at":"0:01","__proto__":{"kind":"seen"}}],"__proto__":{"durationSec":1}}',
      ),
    );
    expect(r.counts).toMatchObject({ total: 1, assumed: 1 });
  });
});

describe("evidence-check bundle", () => {
  const dir = mkdtempSync(join(tmpdir(), "evidence-"));
  const out = join(dir, "evidence-check.mjs");
  const fixture = join(__dirname, "fixtures/video/evidence.json");
  beforeAll(() => {
    execFileSync("node", [join(__dirname, "../scripts/build-evidence-check.mjs"), out], { encoding: "utf8" });
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const exec = (args: string[], input?: string) => {
    try {
      return {
        status: 0,
        stdout: execFileSync("node", [out, ...args], { encoding: "utf8", input, stdio: "pipe" }),
        stderr: "",
      };
    } catch (e) {
      const x = e as { status: number; stderr: string };
      return { status: x.status, stdout: "", stderr: x.stderr };
    }
  };
  const run = (args: string[], input?: string) =>
    JSON.parse(exec(args, input).stdout) as ReturnType<typeof evidenceCheck>;

  it("names the version and the source in its header and output, and runs on a fixture like the module", () => {
    const code = readFileSync(out, "utf8");
    const version = (JSON.parse(readFileSync(join(__dirname, "../manifest.json"), "utf8")) as { version: string })
      .version;
    expect(code.split("\n")[0]).toMatch(
      new RegExp(`^// evidence-check for Better Cooking ${version} \\([0-9A-Za-z._-]+\\)$`),
    );
    expect(code).toContain("Generated, do not edit. Source: better-cooking src/videoEvidence.ts");
    const input: unknown = JSON.parse(readFileSync(fixture, "utf8"));
    const r = run(["--duration", "45", fixture]) as unknown as Record<string, unknown>;
    expect(r.version).toBe(version);
    expect(r.source).toMatch(/^[0-9A-Za-z._-]+$/);
    expect(r).toMatchObject(evidenceCheck(input, { durationSec: 45 }));
    expect(r.counts).toEqual({ total: 6, assumed: 4, seen: 1, heard: 1, dropped: 0 });
    expect(run(["--lang", "en", "--duration", "45"], JSON.stringify(input))).toMatchObject(
      evidenceCheck(input, { lang: "en", durationSec: 45 }),
    );
  });

  it("without git the build names a hash of the sources, and says so", () => {
    const noGit = join(dir, "no-git.mjs");
    const script = join(__dirname, "../scripts/build-evidence-check.mjs");
    // The switch skips git, like a checkout without it.
    execFileSync(process.execPath, [script, noGit], {
      env: { ...process.env, EVIDENCE_CHECK_NO_GIT: "1" },
      stdio: "pipe",
    });
    expect(readFileSync(noGit, "utf8").split("\n")[0]).toMatch(/\(src-[0-9a-f]{10}\)$/);
    const r = JSON.parse(
      execFileSync("node", [noGit, "--no-duration"], {
        encoding: "utf8",
        input: JSON.stringify({ steps: [step({})] }),
      }),
    ) as { source: string };
    expect(r.source).toMatch(/^src-[0-9a-f]{10}$/);
  });

  it("takes the duration only from the argument, not from the JSON", () => {
    const input = JSON.stringify({ durationSec: 600, steps: [step({})] });
    expect(run(["--duration", "5"], input).counts).toMatchObject({ assumed: 1, seen: 0 });
    expect(run(["--duration", "60"], input).counts).toMatchObject({ assumed: 0, seen: 1 });
  });

  it("takes decimals and floors them", () => {
    const input = JSON.stringify({ steps: [step({ at: "0:12" })] });
    expect(run(["--duration", "12.9"], input).durationSec).toBe(12);
    expect(run(["--duration", "12.9"], input).counts.seen).toBe(1);
    expect(run(["--duration", "11.9"], input).counts.seen).toBe(0);
  });

  it("refuses without --duration unless --no-duration, which assumes every step", () => {
    const input = JSON.stringify({ steps: [step({})] });
    expect(exec([], input).status).toBe(2);
    expect(exec([], input).stderr).toMatch(/--duration/);
    const r = run(["--no-duration"], input);
    expect(r.counts).toMatchObject({ assumed: 1, seen: 0 });
    expect(r.durationSec).toBeNull();
    expect(exec(["--no-duration", "--duration", "5"], input).status).toBe(2);
  });

  it("rejects unknown arguments, bad values, a broken input and an empty result", () => {
    const input = JSON.stringify({ steps: [step({})] });
    for (const args of [
      ["--duration", "5", "--bogus"],
      ["--duration", "5", "--lang", "fr"],
      ["--duration", "5", "--lang"],
      ["--duration", "abc"],
      ["--duration", "0"],
      ["--duration", "0.9"],
      ["--duration", "1e3"],
      ["--duration", "-3"],
      ["--duration"],
      ["--duration", "5", "a.json", "b.json"],
    ])
      expect(exec(args, input).status, args.join(" ")).toBe(2);
    expect(exec(["--duration", "5"], "{nope").status).toBe(2);
    const empty = exec(["--duration", "5"], JSON.stringify({ steps: [] }));
    expect(empty.status).toBe(3);
    expect(empty.stderr).toMatch(/no usable step/);
    expect(exec(["--duration", "5"], JSON.stringify({ steps: [null] })).status).toBe(3);
  });
});
