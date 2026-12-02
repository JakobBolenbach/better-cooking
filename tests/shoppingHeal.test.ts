import { describe, expect, it } from "vitest";
import { healList, healSources } from "../src/shoppingHeal";

const titles = (...t: string[]) => new Set(t);

describe("healSources", () => {
  it("makes the pieces of a known title one source", () => {
    expect(healSources(["A", "B", "Zopf"], titles("A, B", "Zopf"))).toEqual(["A, B", "Zopf"]);
  });

  it("takes the longest run", () => {
    expect(healSources(["A", "B", "C"], titles("A, B", "A, B, C"))).toEqual(["A, B, C"]);
  });

  it("changes nothing where no run is a known title or nothing is known", () => {
    expect(healSources(["A", "B"], titles("C, D"))).toEqual(["A", "B"]);
    expect(healSources(["A", "B"], titles())).toEqual(["A", "B"]);
    expect(healSources(["A"], titles("A"))).toEqual(["A"]);
  });

  it("leaves two recipes alone when every piece is a title itself (three recipes: Pasta, Salat, Pasta, Salat)", () => {
    expect(healSources(["Pasta", "Salat"], titles("Pasta", "Salat", "Pasta, Salat"))).toEqual(["Pasta", "Salat"]);
  });

  it("heals a run that has a piece that is no title, even if another piece is one", () => {
    expect(healSources(["Pasta", "Rest"], titles("Pasta", "Pasta, Rest"))).toEqual(["Pasta, Rest"]);
  });
});

describe("healList", () => {
  const known = titles("Pasta", "Salat", "Pasta, Salat");

  it("does not rewrite a line that a current version wrote for two recipes", () => {
    const text = "- [ ] 1 Zwiebel · Pasta, Salat\n- [ ] 2 Eier · Pasta\\, Salat\n";
    expect(healList(text, known)).toBe(text);
  });

  it("rewrites a line with a piece that is no title and keeps the line endings", () => {
    expect(healList("- [ ] 1 Mehl · Teil1, Teil2\r\n", titles("Teil1, Teil2"))).toBe(
      "- [ ] 1 Mehl · Teil1\\, Teil2\r\n",
    );
  });
});
