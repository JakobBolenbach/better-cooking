import { describe, expect, it } from "vitest";
import { errorText, failedText } from "../src/failedText";
import { setLanguage } from "../src/i18n";

describe("failedText", () => {
  it("shows the message of an exception", () => {
    setLanguage("en");
    expect(failedText(new Error("File already exists."))).toBe("That did not work: File already exists.");
  });
  it("accepts anything thrown", () => expect(failedText("boom")).toContain("boom"));
});

describe("errorText (#151)", () => {
  it("takes the message of an exception or a thrown string, cut to the limit", () => {
    expect(errorText(new Error("File already exists."))).toBe("File already exists.");
    expect(errorText("boom")).toBe("boom");
    expect(errorText(new Error("x".repeat(200)))).toHaveLength(120);
    expect(errorText(new Error("x".repeat(200)), 80)).toHaveLength(80);
  });
  it("says unknown when the thrown value carries no message", () => {
    setLanguage("en");
    expect(errorText(new Error(""))).toBe("unknown");
    expect(errorText({ code: 1 })).toBe("unknown");
    expect(errorText(undefined)).toBe("unknown");
  });
});
