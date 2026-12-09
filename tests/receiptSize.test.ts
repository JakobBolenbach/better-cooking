import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../src/i18n";
import { sizeLabel } from "../src/receiptSize";

afterEach(() => setLanguage("en"));

describe("sizeLabel", () => {
  it("gives KB below one MB, at least 1 KB", () => {
    setLanguage("en");
    expect(sizeLabel(0)).toBe("1 KB");
    expect(sizeLabel(2048)).toBe("2 KB");
    expect(sizeLabel(1024 * 1024 - 1)).toBe("1024 KB");
  });
  it("gives MB with one decimal, in the decimal sign of the language", () => {
    const bytes = 1.5 * 1024 * 1024;
    setLanguage("en");
    expect(sizeLabel(bytes)).toBe("1.5 MB");
    setLanguage("de");
    expect(sizeLabel(bytes)).toBe("1,5 MB");
    expect(sizeLabel(2 * 1024 * 1024)).toBe("2,0 MB");
  });
});
