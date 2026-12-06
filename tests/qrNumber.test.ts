// The reversible storage of a QR content (#413): invented text only.
import { describe, expect, it } from "vitest";
import { escapeQr, unescapeQr } from "../src/qrNumber";

describe("escapeQr / unescapeQr", () => {
  it("leaves an ordinary content and an ordinary address unchanged", () => {
    for (const t of ["LP-0000-1111-2222", "https://example.org/a?b=c&d=1", "WIFI:S:x;T:WPA;;"])
      expect(escapeQr(t)).toBe(t);
  });

  it("writes characters that could act as %XX and takes them back exactly", () => {
    const t = "a::b %%c [[x]] `y` <a> \\ \u001d \n \u202e \u2029 \u0100";
    const e = escapeQr(t);
    expect(e).not.toMatch(/[[\]`<\\\u202e\u2029]|::|%%/);
    expect([...e].some((c) => c.charCodeAt(0) < 32)).toBe(false);
    expect(unescapeQr(e)).toBe(t);
  });

  it("escapes a colon only where it makes an action address or a field", () => {
    expect(escapeQr("data:x")).toBe("data%3Ax");
    expect(escapeQr("a:b")).toBe("a:b");
  });

  it("leaves a % that is no escape of its own as it is", () => {
    expect(unescapeQr("100% %41 %zz")).toBe("100% %41 %zz");
    expect(unescapeQr(escapeQr("%25 %5B"))).toBe("%25 %5B");
  });
});
