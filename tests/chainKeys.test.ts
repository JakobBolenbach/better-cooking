// Prices, choices and hand prices keyed by chain (#327, ADR 0012 D8): a Store cell naming a stop, a legacy store section or a chain is read as the
// chain; a local shop stays as it is; nothing is rewritten.
import { describe, expect, it } from "vitest";
import { keyChoices, keyerOf } from "../src/chainKeys";
import { parseProductChoices } from "../src/productChoices";

const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const NOTE = `# Stores

## Penny Altstadt
- Chain: penny
- Market: 100001 · Weg 1

## Corner shop
- Place: Köln

## Branches

${HEAD}| Kaufland | Kaufland Süd | x |  | DE1234 | yes |
| Penny | Penny Neu | y |  | 100002 | no |
`;

describe("the keyer", () => {
  const k = keyerOf(NOTE);
  it("reads a legacy store section and a stop as its chain, and a chain's own name as the chain", () => {
    expect(k.refOf("Penny Altstadt")).toMatchObject({ id: "penny", name: "Penny" });
    expect(k.refOf("penny altstadt")).toMatchObject({ id: "penny" });
    expect(k.refOf("Kaufland Süd")).toMatchObject({ id: "kaufland", name: "Kaufland" });
    expect(k.refOf("Aldi Süd")).toMatchObject({ id: "aldi-sued", name: "Aldi Süd" });
    expect(k.refOf("PENNY")).toMatchObject({ id: "penny" });
  });
  it("leaves a local shop and the bare word Aldi as they are", () => {
    expect(k.refOf("Corner shop")).toBeUndefined();
    expect(k.refOf("Aldi")).toBeUndefined();
    expect(k.refOf("Rewe Mitte")).toBeUndefined();
  });
  it("counts the stops per chain and the used ones", () => {
    expect(k.chains.get("penny")).toMatchObject({ stops: 2, used: 1 });
    expect(k.chains.get("kaufland")).toMatchObject({ stops: 1, used: 1 });
  });
  it("a chain that is not built is still a chain by its stops", () => {
    const rewe = keyerOf(`# S\n\n## Branches\n\n${HEAD}| REWE | Rewe Mitte | x |  |  | yes |\n`);
    expect(rewe.refOf("Rewe Mitte")).toMatchObject({ id: "rewe", name: "REWE" });
  });
  it("a hostile stop name that equals nothing breaks nothing", () => {
    const hostile = keyerOf(`# S\n\n## Branches\n\n${HEAD}| constructor | __proto__ | x |  |  | yes |\n`);
    expect(hostile.refOf("__proto__")).toMatchObject({ id: "constructor" });
    expect(hostile.refOf("toString")).toBeUndefined();
  });
});

describe("choices", () => {
  it("are read with the chain's name where they name a store of a chain; the note is not changed", () => {
    const text = `${NOTE}\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Milch | Penny Altstadt | Vollmilch | yes |\n| Milch | Corner shop | Frischmilch | no |\n`;
    const keyed = keyChoices(parseProductChoices(text), keyerOf(text));
    expect(keyed.map((c) => c.store)).toEqual(["Penny", "Corner shop"]);
    expect(text).toContain("| Milch | Penny Altstadt | Vollmilch | yes |");
  });
});
