// The choice of the own AI per kind of action (ADR 0022 decisions 2 and 4).
import { describe, expect, it } from "vitest";
import { LOCAL_KEYS } from "../src/localKeys";
import { fits, pickFor, readChoices, withChoice, type AiInfo } from "../src/aiChoice";

const ai = (id: string, o: Partial<AiInfo> = {}): AiInfo => ({
  id,
  label: `AI ${id}`,
  ready: true,
  vision: "yes",
  ...o,
});

describe("which AIs fit a kind", () => {
  it("needs a ready AI for text kinds, whatever the model", () => {
    for (const kind of ["import", "translate", "cook"] as const) {
      expect(fits(kind, ai("a", { vision: "no" }))).toBe(true);
      expect(fits(kind, ai("a", { ready: false }))).toBe(false);
    }
  });

  it("needs a model that does not refuse pictures for receipts", () => {
    expect(fits("receipt", ai("a", { vision: "no" }))).toBe(false);
    expect(fits("receipt", ai("a", { vision: "unknown" }))).toBe(true);
    expect(fits("receipt", ai("a", { ready: false }))).toBe(false);
  });
});

describe("the choice per kind", () => {
  const three = [ai("aaaaaaaa"), ai("bbbbbbbb"), ai("cccccccc")];

  it("shows nothing for one AI set up", () => {
    const p = pickFor("translate", [ai("main")], "main");
    expect(p).toMatchObject({ id: "main", show: "none" });
  });

  it("lists the default first, then the order of the list", () => {
    const p = pickFor("cook", three, "bbbbbbbb");
    expect(p.options.map((o) => o.id)).toEqual(["bbbbbbbb", "aaaaaaaa", "cccccccc"]);
    expect(p).toMatchObject({ id: "bbbbbbbb", show: "select" });
    expect(p.skipped).toBeUndefined();
  });

  it("takes the remembered AI when it is still set up, ready and fits", () => {
    expect(pickFor("cook", three, "aaaaaaaa", "cccccccc").id).toBe("cccccccc");
  });

  it("falls back to the default when the remembered AI is gone or not ready", () => {
    expect(pickFor("cook", three, "aaaaaaaa", "dddddddd").id).toBe("aaaaaaaa");
    const gone = [ai("aaaaaaaa"), ai("bbbbbbbb", { ready: false })];
    expect(pickFor("cook", gone, "aaaaaaaa", "bbbbbbbb")).toMatchObject({ id: "aaaaaaaa", show: "fixed" });
  });

  it("does not offer an AI that is not ready and says why the default was not used", () => {
    const p = pickFor("translate", [ai("aaaaaaaa", { ready: false }), ai("bbbbbbbb")], "aaaaaaaa");
    expect(p.options.map((o) => o.id)).toEqual(["bbbbbbbb"]);
    expect(p).toMatchObject({ id: "bbbbbbbb", show: "fixed", skipped: { label: "AI aaaaaaaa", reason: "notReady" } });
  });

  it("takes the first that fits for a receipt when the default takes no pictures", () => {
    const all = [ai("aaaaaaaa", { vision: "no" }), ai("bbbbbbbb", { vision: "unknown" }), ai("cccccccc")];
    const p = pickFor("receipt", all, "aaaaaaaa");
    expect(p).toMatchObject({ id: "bbbbbbbb", show: "select", skipped: { reason: "noVision" } });
    expect(p.options).toEqual([
      { id: "bbbbbbbb", label: "AI bbbbbbbb", unsure: true },
      { id: "cccccccc", label: "AI cccccccc", unsure: false },
    ]);
  });

  it("marks 'not sure' only for receipts", () => {
    const p = pickFor("cook", [ai("aaaaaaaa", { vision: "unknown" }), ai("bbbbbbbb")], "aaaaaaaa");
    expect(p.options.every((o) => !o.unsure)).toBe(true);
  });

  it("does not give a reason when the user's own remembered choice is used", () => {
    const all = [ai("aaaaaaaa", { ready: false }), ai("bbbbbbbb"), ai("cccccccc")];
    expect(pickFor("cook", all, "aaaaaaaa", "cccccccc").skipped).toBeUndefined();
  });

  it("shows nothing and keeps the default id when no AI fits (the existing messages stand)", () => {
    const p = pickFor("receipt", [ai("aaaaaaaa", { vision: "no" }), ai("bbbbbbbb", { ready: false })], "aaaaaaaa");
    expect(p).toMatchObject({ id: "aaaaaaaa", show: "none", options: [] });
  });
});

describe("when no AI fits for receipts", () => {
  it("names the first AI that is ready, so its model that takes no pictures is the one the screen talks about", () => {
    const all = [ai("aaaaaaaa", { ready: false }), ai("bbbbbbbb", { vision: "no" })];
    expect(pickFor("receipt", all, "aaaaaaaa")).toMatchObject({ id: "bbbbbbbb", show: "none", options: [] });
  });
  it("keeps the default's id when none is ready", () => {
    expect(
      pickFor("receipt", [ai("aaaaaaaa", { ready: false }), ai("bbbbbbbb", { ready: false })], "aaaaaaaa").id,
    ).toBe("aaaaaaaa");
  });
});

describe("the remembered choice", () => {
  it("lives in the local storage key better-cooking-ai-choice", () => {
    expect(LOCAL_KEYS.aiChoice).toBe("better-cooking-ai-choice");
  });

  it("reads an object with an id per kind", () => {
    expect(readChoices({ cook: "main", translate: "ab12cd34" })).toEqual({ cook: "main", translate: "ab12cd34" });
    expect(readChoices('{"import":"main"}')).toEqual({ import: "main" });
  });

  it("drops what is not well-formed", () => {
    expect(readChoices({ cook: "MAIN", translate: 5, receipt: "../x", other: "main", import: "ab12cd34" })).toEqual({
      import: "ab12cd34",
    });
    for (const bad of [null, undefined, 7, [], "{", "[1]", "null", true]) expect(readChoices(bad)).toEqual({});
  });

  it("is not fooled by inherited properties", () => {
    expect(readChoices(JSON.parse('{"__proto__":{"cook":"main"}}'))).toEqual({});
  });

  it("keeps the other kinds when one is chosen, and ignores a bad id", () => {
    expect(withChoice({ cook: "main" }, "translate", "ab12cd34")).toEqual({ cook: "main", translate: "ab12cd34" });
    expect(withChoice({ cook: "main" }, "cook", "nope!")).toEqual({ cook: "main" });
  });
});
