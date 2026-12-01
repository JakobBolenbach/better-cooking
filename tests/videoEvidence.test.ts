import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readMarkers } from "../src/evidenceMarkers";
import { MAX_STEPS, MAX_TEXT, MAX_WHY, evidenceCheck } from "../src/videoEvidence";

const step = (o: object) => ({ text: "Teig kneten.", kind: "seen", at: "0:12", ...o });

describe("evidenceCheck", () => {
  it("seen and heard steps with a valid timestamp get a video marker", () => {
    const r = evidenceCheck({ durationSec: 60, steps: [step({}), step({ kind: "heard", at: "0:59" })] });
    expect(r.steps).toEqual(["Teig kneten. (Video 0:12)", "Teig kneten. (Video 0:59)"]);
    expect(r.counts).toEqual({ total: 2, assumed: 0, seen: 1, heard: 1, dropped: 0 });
    expect(r.durationChecked).toBe(true);
  });

  it("a timestamp is normalised", () => {
    expect(evidenceCheck({ durationSec: 600, steps: [step({ at: "00:05" })] }).steps[0]).toBe(
      "Teig kneten. (Video 0:05)",
    );
  });

  it("a timestamp outside the video, a bad one or none makes an assumption", () => {
    const r = evidenceCheck({
      durationSec: 30,
      steps: [step({ at: "0:31" }), step({ at: "x" }), step({ at: undefined })],
    });
    expect(r.counts).toMatchObject({ total: 3, assumed: 3, seen: 0 });
    for (const s of r.steps) expect(s).toMatch(/\(Annahme: .+\)$/);
  });

  it("the end of the video is inside", () => {
    expect(evidenceCheck({ durationSec: 12, steps: [step({})] }).counts.seen).toBe(1);
  });

  it("without a duration only the form is checked, and the result says so", () => {
    const r = evidenceCheck({ steps: [step({ at: "99:00" })] });
    expect(r.counts.seen).toBe(1);
    expect(r.durationChecked).toBe(false);
    for (const d of [0, -5, NaN, Infinity, "60", null])
      expect(evidenceCheck({ durationSec: d, steps: [step({})] }).durationChecked).toBe(false);
  });

  it("an assumed step keeps its reason, in the note language", () => {
    const s = { text: "Backen.", kind: "assumed", why: "Zeit fehlt" };
    expect(evidenceCheck({ steps: [s] }, "de").steps[0]).toBe("Backen. (Annahme: Zeit fehlt)");
    expect(evidenceCheck({ steps: [s] }, "en").steps[0]).toBe("Backen. (Assumption: Zeit fehlt)");
    expect(evidenceCheck({ steps: [{ text: "Bake.", kind: "assumed" }] }, "en").steps[0]).toBe(
      "Bake. (Assumption: not shown in the video)",
    );
  });

  it("an assumed step never gets a video marker, whatever it carries", () => {
    const r = evidenceCheck({ durationSec: 60, steps: [step({ kind: "assumed", at: "0:10" })] });
    expect(r.steps[0]).toMatch(/\(Annahme: /);
    expect(r.counts.assumed).toBe(1);
  });

  it("unknown kinds are assumptions", () => {
    expect(evidenceCheck({ steps: [step({ kind: "SEEN" }), step({ kind: 7 })] }).counts.assumed).toBe(2);
  });

  it("markers the AI put into the text or the reason cannot forge evidence", () => {
    const r = evidenceCheck({
      durationSec: 60,
      steps: [
        { text: "Ofen an (Video 0:03) (Annahme: egal)", kind: "assumed", why: "Grund (Video 0:04) (mit Klammer)" },
        { text: "Backen (Video 0:01)", kind: "seen", at: "0:50" },
      ],
    });
    expect(r.steps[0]).toBe("Ofen an (Annahme: Grund mit Klammer)");
    expect(readMarkers(r.steps[0]).videoSec).toBeUndefined();
    expect(r.steps[1]).toBe("Backen (Video 0:50)");
  });

  it("one marker per line, always at the end", () => {
    for (const s of evidenceCheck({ durationSec: 60, steps: [step({}), step({ kind: "assumed", why: "a" })] }).steps)
      expect(s.match(/\((?:Video|Annahme)/g)).toHaveLength(1);
  });

  it("defuses the text: no embeds, links, code, comments, HTML, fields, line breaks", () => {
    const hostile = "![[geheim]] [x](obsidian://open) `dv` %% c %% <script>x</script> key:: v\n# Heading\r\n- item";
    const [line] = evidenceCheck({ steps: [{ text: hostile, kind: "assumed", why: hostile }] }).steps;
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
    const r = evidenceCheck({
      steps: [{ text: "a".repeat(MAX_TEXT * 5), kind: "assumed", why: "b".repeat(MAX_WHY * 5) }],
    });
    const { why } = readMarkers(r.steps[0]);
    expect(why).toHaveLength(MAX_WHY);
    expect(r.steps[0].length).toBeLessThanOrEqual(MAX_TEXT + MAX_WHY + 20);
    const many = evidenceCheck({ steps: Array.from({ length: MAX_STEPS + 20 }, () => step({})) });
    expect(many.counts).toMatchObject({ total: MAX_STEPS, dropped: 20 });
  });

  it("drops entries that are no object or have no text", () => {
    const r = evidenceCheck({
      steps: [null, 5, "x", [], { kind: "seen", at: "0:01" }, { text: 5 }, { text: "  " }, step({})],
    });
    expect(r.counts).toMatchObject({ total: 1, dropped: 7 });
  });

  it("rejects anything that is not the schema without throwing", () => {
    for (const bad of [null, undefined, 5, "x", [], {}, { steps: "x" }, { steps: {} }]) {
      expect(evidenceCheck(bad)).toEqual({
        steps: [],
        counts: { total: 0, assumed: 0, seen: 0, heard: 0, dropped: 0 },
        durationChecked: false,
      });
    }
  });

  it("is not fooled by prototype keys", () => {
    const r = evidenceCheck(
      JSON.parse(
        '{"steps":[{"text":"x","kind":"seen","at":"0:01","__proto__":{"kind":"seen"}}],"__proto__":{"durationSec":1}}',
      ),
    );
    expect(r.counts.total).toBe(1);
  });
});

describe("evidence-check bundle", () => {
  const dir = mkdtempSync(join(tmpdir(), "evidence-"));
  const out = join(dir, "evidence-check.mjs");
  const fixture = join(__dirname, "fixtures/video/evidence.json");
  beforeAll(() => {
    build();
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const build = () =>
    execFileSync("node", [join(__dirname, "../scripts/build-evidence-check.mjs"), out], { encoding: "utf8" });
  const run = (args: string[], input?: string) =>
    JSON.parse(execFileSync("node", [out, ...args], { encoding: "utf8", input })) as ReturnType<typeof evidenceCheck>;

  it("is built with a version note and runs on a fixture, from a file and from stdin, like the module", () => {
    const code = readFileSync(out, "utf8");
    const version = (JSON.parse(readFileSync(join(__dirname, "../manifest.json"), "utf8")) as { version: string })
      .version;
    expect(code.split("\n")[0]).toBe(`// evidence-check for Better Cooking ${version}`);
    expect(code).toContain("Generated, do not edit. Source: better-cooking src/videoEvidence.ts");
    const input: unknown = JSON.parse(readFileSync(fixture, "utf8"));
    expect(run([fixture])).toEqual(evidenceCheck(input, "de"));
    expect(run(["--lang", "en"], JSON.stringify(input))).toEqual(evidenceCheck(input, "en"));
    expect(run([fixture]).counts).toEqual({ total: 6, assumed: 4, seen: 1, heard: 1, dropped: 0 });
  });

  it("answers a broken input with exit code 2", () => {
    let status: number | null = null;
    try {
      execFileSync("node", [out], { input: "{nope", stdio: "pipe" });
    } catch (e) {
      status = (e as { status: number }).status;
    }
    expect(status).toBe(2);
  });
});
