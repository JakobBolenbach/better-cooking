import { describe, expect, it } from "vitest";
import { jsonLdBlocks } from "../src/schemaorg";
import { scriptBlocks } from "../src/scriptBlocks";
import { scriptJson } from "../src/socialText";

describe("scriptBlocks", () => {
  it("lists the closed script blocks with their attributes and body, in order", () => {
    const html = '<p>x</p><script id="a" type="x">{"v":1}</script><SCRIPT>b</SCRIPT ><script src="s"></script>';
    expect([...scriptBlocks(html)]).toEqual([
      { attrs: ' id="a" type="x"', body: '{"v":1}' },
      { attrs: "", body: "b" },
      { attrs: ' src="s"', body: "" },
    ]);
  });
  it("skips over the body of a script, and stops at an unclosed tag or script", () => {
    expect([...scriptBlocks("<script>a<script>b</script>")].map((b) => b.body)).toEqual(["a<script>b"]);
    expect([...scriptBlocks('<script id="a"')]).toEqual([]);
    expect([...scriptBlocks("<script>never closed")]).toEqual([]);
    expect([...scriptBlocks("<scripts>no</scripts>")]).toEqual([]);
  });
  it("stays linear on a page of unclosed script tags", () => {
    const t = Date.now();
    expect([...scriptBlocks("<script ".repeat(300_000))]).toEqual([]);
    expect([...scriptBlocks("<script a>".repeat(300_000))]).toEqual([]);
    expect(Date.now() - t).toBeLessThan(2000);
  });
});

describe("scriptJson and jsonLdBlocks on the shared scan", () => {
  it("finds a script by id (both quotes, spaces around =) and gives undefined for missing, unclosed or broken JSON", () => {
    expect(scriptJson('<script id="a" type="x">{"v":1}</script>', "a")).toEqual({ v: 1 });
    expect(scriptJson("<script type='x' id = 'a'>[2]</script>", "a")).toEqual([2]);
    expect(scriptJson('<script data-id="a">{"v":1}</script>', "a")).toBeUndefined();
    expect(scriptJson('<script id="ab">{"v":1}</script>', "a")).toBeUndefined();
    expect(scriptJson("<p></p>", "a")).toBeUndefined();
    expect(scriptJson('<script id="a">{"v":1}', "a")).toBeUndefined();
    expect(scriptJson('<script id="a">{bad</script>', "a")).toBeUndefined();
  });
  it("lists the JSON-LD blocks that parse, in order", () => {
    const html =
      '<script type="application/ld+json">{"a":1}</script><script type=application/ld+json>{bad</script><script TYPE = "application/ld+json">[2]</script><script>{"x":1}</script>';
    expect(jsonLdBlocks(html)).toEqual([{ a: 1 }, [2]]);
  });
});
