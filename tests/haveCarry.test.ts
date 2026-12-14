// "What can I cook?" (#621): a missing, needed or gone piece without a name carries its effect to the next piece
// ("Was fehlt, sind Eier"), and a name with "auch"/"too" follows the statement before it ("die Eier sind alle, die
// Milch auch"). What the user says is still there must stay there. Self-written sentences.
import { describe, expect, it } from "vitest";
import { haveItems } from "../src/haveText";
import { cookFromHome, prepareRecipes, type CookRecipe } from "../src/cookFromHome";

const lower = (xs: string[]) => xs.map((x) => x.toLowerCase());

const recipe = (title: string, line: string): CookRecipe => ({
  path: `${title}.md`,
  title,
  ingredients: [{ ingredients: [line] }],
});
const eats = prepareRecipes([
  recipe("Eierspeise", "4 Eier"),
  recipe("Milchbrei", "1 l Milch"),
  recipe("Butterbrot", "100 g Butter"),
  recipe("Reispfanne", "200 g Reis"),
  recipe("Egg dish", "4 eggs"),
  recipe("Milk pudding", "1 l milk"),
]);
const cooks = (text: string) => cookFromHome(eats, text).map((m) => m.title);

describe("a piece without a name carries to the next piece", () => {
  it.each([
    "Was fehlt, sind Eier",
    "Was fehlt, Eier",
    "Was alle ist, Milch und Eier",
    "Was ich brauche, ist Milch",
    "Was ich brauche, Eier und Milch",
    "What's missing, eggs",
    "What's missing is eggs",
    "What I need is milk",
    "What I need, is milk",
  ])("is not there: %s", (text) => {
    expect(haveItems(text)).toEqual([]);
  });

  it("covers the whole run of names, commas and und alike", () => {
    expect(haveItems("Was mir fehlt, sind Eier, Milch und Butter")).toEqual([]);
    expect(haveItems("Was fehlt, Eier, Milch, Butter")).toEqual([]);
    expect(haveItems("Was fehlt, sind Eier, Butter habe ich")).toEqual(["Butter"]);
    expect(lower(haveItems("What's missing is eggs, I have milk"))).toEqual(["milk"]);
  });

  it("reads a run that ends in a statement of having as there", () => {
    expect(haveItems("Ich muss einkaufen, Reis und Nudeln sind noch übrig")).toEqual(["Reis", "Nudeln"]);
    expect(haveItems("Ich brauche was, Eier und Milch habe ich")).toEqual(["Eier", "Milch"]);
    expect(lower(haveItems("I need to shop, eggs and milk are still there"))).toEqual(["eggs", "milk"]);
  });

  it("ends at a piece with a verb of having without a name", () => {
    expect(haveItems("Was ich brauche, hab ich da, Eier und Milch")).toEqual(["Eier", "Milch"]);
  });

  it.each(["What's gone, eggs", "What's out, milk", "What we ran out of, milk and eggs", "What's missing, eggs"])(
    "reads what's and ran out of as openers: %s",
    (text) => {
      expect(haveItems(text)).toEqual([]);
    },
  );

  it("a bare noch/still does not end a run", () => {
    expect(haveItems("Was mir fehlt, sind Eier und noch Milch")).toEqual([]);
    expect(haveItems("Ich muss einkaufen, Eier, Milch und noch Brot")).toEqual([]);
    expect(haveItems("Ich muss einkaufen, Reis ist noch übrig")).toEqual(["Reis"]);
    expect(haveItems("Nothing to buy, eggs are still there")).toEqual(["eggs"]);
  });

  it("reads a list of bare names before the end piece as its subject", () => {
    expect(haveItems("Ich muss einkaufen, Reis, Nudeln und Linsen sind noch da")).toEqual(["Reis", "Nudeln", "Linsen"]);
    expect(haveItems("Ich muss einkaufen, Reis und Nudeln sind aber noch da")).toEqual(["Reis", "Nudeln"]);
    expect(haveItems("Ich muss einkaufen, Reis ist aber noch da")).toEqual(["Reis"]);
  });

  it("does not read go shopping or go to the store as something that must go", () => {
    expect(haveItems("I need to go shopping, eggs and milk")).toEqual([]);
    expect(haveItems("I have to go to the store, eggs and milk")).toEqual([]);
    expect(haveItems("The milk has to go, I have eggs")).toEqual(["milk", "eggs"]);
  });

  it.each([
    "Ich brauche nur Eier",
    "Was fehlt, ist nur Milch",
    "Was fehlt, sind aber Eier",
    "What I need is only milk",
  ])("nur/only/aber after a marker is no cut: %s", (text) => {
    expect(haveItems(text)).toEqual([]);
  });

  it("keeps nur and aber as cuts elsewhere", () => {
    expect(haveItems("Ich habe nur Eier")).toEqual(["Eier"]);
    expect(haveItems("Ich habe Eier, aber keine Milch")).toEqual(["Eier"]);
  });

  it("a relative opener that took nothing still takes back what stands before it", () => {
    expect(haveItems("Ich habe Reis und Brot, was alle ist")).toEqual(["Reis"]);
  });

  it("does not take a last piece that ends at aber", () => {
    expect(haveItems("Ich muss einkaufen, Reis ist aber noch da")).toEqual(["Reis"]);
  });

  it("does not take back what stands before a relative opener", () => {
    expect(haveItems("Ich habe Reis, was alle ist, sind Eier")).toEqual(["Reis"]);
    expect(haveItems("Reis, das ist alle")).toEqual([]);
  });

  it("does not take a statement that says it is there", () => {
    expect(haveItems("Ich muss einkaufen, Reis ist noch übrig")).toEqual(["Reis"]);
    expect(haveItems("Ich muss einkaufen, Milch habe ich")).toEqual(["Milch"]);
  });

  it.each([
    ["Ich muss heute nicht einkaufen, Reis und Nudeln sind noch übrig", ["Reis", "Nudeln"]],
    ["Mir fehlt nichts, Eier liegen noch im Kühlschrank", ["Eier"]],
    ["Nothing to buy, eggs are still there", ["eggs"]],
    ["No, eggs are still left", ["eggs"]],
    ["Ich brauche Eier, Milch habe ich", ["Milch"]],
    ["Ich habe Eier, Milch auch", ["Eier", "Milch"]],
  ])("keeps what is still there: %s", (text, items) => {
    expect(haveItems(text)).toEqual(items);
  });

  it.each([
    ["Was fehlt, sind Eier", []],
    ["Ich brauche nur Eier", []],
    ["I need to go shopping, eggs and milk", []],
    ["Was alle ist, Milch und Eier", []],
    ["What's missing is eggs", []],
    ["What I need is milk", []],
    ["Was fehlt, sind Eier, Reis habe ich", ["Reispfanne"]],
    ["Mir fehlt nichts, Eier liegen noch im Kühlschrank", ["Eierspeise"]],
  ])("cooks only what is there: %s", (text, titles) => {
    expect(cooks(text)).toEqual(titles);
  });
});

describe("a name with auch/too follows the statement before it", () => {
  it.each([
    "Die Eier sind alle, die Milch auch",
    "Eier sind alle, Milch ebenfalls",
    "Milch ist alle, Eier auch",
    "The eggs are gone, the milk too",
    "Eggs are gone, milk also",
    "Eggs are gone, milk as well",
    "Ich habe keine Eier, Milch auch",
    "Die Eier sind alle, auch die Milch",
    "Die Eier sind alle, die Milch auch schon",
    "Die Eier sind alle, die Milch ebenso",
    "Die Eier sind alle, die Milch genauso",
  ])("gone stays gone: %s", (text) => {
    expect(haveItems(text)).toEqual([]);
  });

  it("goes on over a chain and stops at the next plain piece", () => {
    expect(haveItems("Eier sind alle, Milch auch, Butter auch")).toEqual([]);
    expect(haveItems("Die Eier sind alle, die Milch auch, Butter habe ich")).toEqual(["Butter"]);
  });

  it("there stays there", () => {
    expect(haveItems("Ich habe Eier, Milch auch")).toEqual(["Eier", "Milch"]);
    expect(lower(haveItems("I have eggs, milk too"))).toEqual(["eggs", "milk"]);
    expect(haveItems("Eier sind noch da, Milch ebenfalls")).toEqual(["Eier", "Milch"]);
  });

  it.each([
    ["Die Eier sind alle, die Milch auch", []],
    ["The eggs are gone, the milk too", []],
    ["Die Eier sind alle, die Milch auch, Reis habe ich", ["Reispfanne"]],
    ["Ich habe Eier, Milch auch", ["Eierspeise", "Milchbrei"]],
    ["I have eggs, milk too", ["Egg dish", "Milk pudding"]],
  ])("cooks only what is there: %s", (text, titles) => {
    expect(cooks(text)).toEqual(titles);
  });
});
