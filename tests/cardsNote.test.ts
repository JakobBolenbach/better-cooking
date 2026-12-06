import { describe, expect, it } from "vitest";
import jsQR from "jsqr";
import {
  applyCardEdit,
  countCards,
  imageTarget,
  parseCardType,
  readCards,
  type Card,
  type CardEdit,
  type CardEntry,
} from "../src/cardsNote";
import { qrPixels } from "./qrHelper";

// Invented numbers only.
const NOTE = `# Karten

Meine Karten, von Hand gepflegt.

## Beispielmarkt
- Nummer: 4006381333931
- Typ: EAN-13
- PIN: 0000
![[beispielmarkt.jpg]]
Eine Notiz von mir.

## Testpost
- Nummer: 12345678
- Typ: Code 128

## App-Laden
- Typ: App
`;

const card = (o: Partial<Card> = {}): Card => ({ name: "Neu", number: "", type: "", photo: "", ...o });
const cardAt = (text: string, i: number): CardEntry => readCards(text)[i];
const save = (text: string, c: Card, before?: CardEntry, lang: "de" | "en" = "de") =>
  applyCardEdit(text, { kind: "save", card: c, before }, lang, "Karten");
const remove = (text: string, before: CardEntry) => applyCardEdit(text, { kind: "remove", before }, "de", "Karten");

describe("readCards", () => {
  it("reads number, type and photo, in either language", () => {
    expect(readCards(NOTE).map(({ name, number, type, photo }) => ({ name, number, type, photo }))).toEqual([
      { name: "Beispielmarkt", number: "4006381333931", type: "ean13", photo: "beispielmarkt.jpg" },
      { name: "Testpost", number: "12345678", type: "code128", photo: "" },
      { name: "App-Laden", number: "", type: "app", photo: "" },
    ]);
    const en = "## Shop\n- Number: 4006381333931\n- Type: EAN-13\n";
    expect(readCards(en)[0]).toMatchObject({ number: "4006381333931", type: "ean13" });
  });

  it("counts the user's own lines in a section, not the plugin's and not empty ones", () => {
    expect(cardAt(NOTE, 0).extra).toBe(2);
    expect(cardAt(NOTE, 1).extra).toBe(0);
  });

  it("never reads a PIN or password line", () => {
    const text = "## X\n- PIN: 9999\n- Password: hunter2\n- Passwort: geheim\n- Number: 1\n";
    expect(JSON.stringify(readCards(text))).not.toMatch(/9999|hunter2|geheim/);
  });

  it("takes only an image as the photo, never a note embed", () => {
    const text =
      "## A\n![[Andere Notiz]]\n![[x.md]]\n![[https://evil.example/a.png]]\n![[../up.png]]\n![[ok.png|200]]\n";
    expect(readCards(text)[0].photo).toBe("ok.png");
    expect(readCards("## A\n![[Andere Notiz]]\n")[0].photo).toBe("");
  });

  it("ends a section at a heading of any level and ignores headings in code fences", () => {
    const text = "# T\n## Leer\n```\n## kein Heading\n```\n### unter\n- Number: 5\n## Zwei\n";
    expect(readCards(text).map((c) => c.name)).toEqual(["Leer", "Zwei"]);
    expect(readCards(text)[0].number).toBe("");
  });

  it("closes a fence only with the same character, as long and with nothing after it", () => {
    const text = "## A\n````\n```\n## in fence\n~~~~\n## still in\n````\n## B\n";
    expect(readCards(text).map((c) => c.name)).toEqual(["A", "B"]);
  });

  it("opens a fence with an info string and ignores headings inside it", () => {
    const text = "## A\n```js\n## in code\n- Number: 9\n```\n- Number: 1\n~~~md\n## also code\n~~~\n## B\n";
    expect(readCards(text).map((c) => [c.name, c.number])).toEqual([
      ["A", "1"],
      ["B", ""],
    ]);
  });

  it("reads a name with backticks or a hash inside it as written", () => {
    expect(readCards("## `Code` Karte\n## C# Laden\n").map((c) => c.name)).toEqual(["`Code` Karte", "C# Laden"]);
  });

  it("reads CRLF notes and an unknown type as no type", () => {
    const c = readCards("## A\r\n- Number: 5\r\n- Type: Magnetic stripe\r\n")[0];
    expect(c).toMatchObject({ number: "5", type: "" });
  });

  it("keeps two cards with one name apart by their place", () => {
    const two = "## Same\n- Number: 1\n\n## Same\n- Number: 2\n";
    expect(readCards(two).map((c) => [c.index, c.number])).toEqual([
      [0, "1"],
      [1, "2"],
    ]);
  });
});

describe("countCards", () => {
  it("counts the sections readCards reads, also a card with a name only", () => {
    expect(countCards(NOTE)).toBe(3);
    expect(countCards("# Kundenkarten\n\n## Ideen\nirgendwas\n")).toBe(1);
    expect(countCards("# Kundenkarten\n\nIdeen\n### Unterpunkt\n")).toBe(0);
    expect(readCards("# Kundenkarten\n\n## Ideen\nirgendwas\n")).toHaveLength(1);
    expect(countCards("## Nur Foto\n![[a.png]]\n")).toBe(1);
    expect(countCards("## Notiz\n![[Andere Notiz]]\n")).toBe(1);
  });
});

describe("parseCardType and imageTarget", () => {
  it("normalises type spellings", () => {
    expect(
      ["EAN-13", "ean13", "EAN 13", "Code 128", "code128", "App", "app", "EAN-8", "QR", "QR code", "x"].map(
        parseCardType,
      ),
    ).toEqual(["ean13", "ean13", "ean13", "code128", "code128", "app", "app", "ean8", "qr", "qr", ""]);
  });
  it("accepts vault images only", () => {
    expect(imageTarget("Anhang/k.JPG")).toBe("Anhang/k.JPG");
    expect(imageTarget("k.png|300")).toBe("k.png");
    for (const bad of [
      "javascript:alert(1)//x.png",
      "a.md",
      "a",
      "/etc/a.png",
      "a/../b.png",
      "http://x/a.png",
      "a\\b.png",
      "a[b].png",
      "",
      "a\nb.png",
    ])
      expect(imageTarget(bad)).toBe("");
  });
});

describe("saving a card", () => {
  it("round trips: an edit changes only its card, all other text stays identical", () => {
    const before = cardAt(NOTE, 1);
    const r = save(NOTE, { ...before, number: "87654321" }, before);
    expect(r.result).toBe("ok");
    expect(r.text).toBe(NOTE.replace("12345678", "87654321"));
  });

  it("keeps the user's own lines in the section, also PIN", () => {
    const before = cardAt(NOTE, 0);
    const r = save(NOTE, { ...before, number: "5012345678900" }, before);
    expect(r.text).toContain("- PIN: 0000\n![[beispielmarkt.jpg]]\nEine Notiz von mir.");
    expect(readCards(r.text)[0].number).toBe("5012345678900");
  });

  it("an unchanged save is byte-identical, whatever the label language", () => {
    const text = "## A\n* number: 1\n* TYP: ean13\n![[a.png|200]]\n";
    const c = cardAt(text, 0);
    expect(save(text, c, c, "en").text).toBe(text);
  });

  it("a change to one field never rewrites the label or text of the others", () => {
    const text = "## A\n* number: 1::2\n* TYP: ean13\n";
    const c = cardAt(text, 0);
    expect(save(text, { ...c, type: "ean8" }, c, "en").text).toBe("## A\n* number: 1::2\n- Type: EAN-8\n");
  });

  it("adds a card at the end in the note language, with a title for a new note", () => {
    const r = save("", card({ name: "Neu", number: "42", type: "app" }));
    expect(r.text).toBe("# Karten\n\n## Neu\n- Nummer: 42\n- Typ: App\n");
    const en = save(NOTE, card({ number: "7", type: "ean8", photo: "p.png" }), undefined, "en");
    expect(en.text.startsWith(NOTE)).toBe(true);
    expect(en.text.slice(NOTE.length)).toBe("\n## Neu\n- Number: 7\n- Type: EAN-8\n![[p.png]]\n");
  });

  it("adds missing lines after the owned ones and removes emptied ones", () => {
    const before = cardAt(NOTE, 2);
    expect(save(NOTE, { ...before, number: "99" }, before).text).toContain("## App-Laden\n- Typ: App\n- Nummer: 99\n");
    const b1 = cardAt(NOTE, 0);
    const cleared = save(NOTE, { ...b1, number: "", photo: "" }, b1).text;
    expect(cleared).toContain("## Beispielmarkt\n- Typ: EAN-13\n- PIN: 0000\nEine Notiz von mir.");
  });

  it("renames in place", () => {
    const before = cardAt(NOTE, 1);
    expect(save(NOTE, { ...before, name: "Postfiliale" }, before).text).toBe(
      NOTE.replace("## Testpost", "## Postfiliale"),
    );
  });

  it("refuses when the card is not as the dialog saw it (compare and set)", () => {
    const before = cardAt(NOTE, 1);
    const changed = NOTE.replace("12345678", "11111111");
    expect(save(changed, { ...before, number: "5" }, before)).toEqual({ text: changed, result: "conflict" });
    const gone = NOTE.replace(/## Testpost[\s\S]*?\n\n/, "");
    expect(save(gone, { ...before, number: "5" }, before).result).toBe("conflict");
  });

  it("takes names as one when they fold alike (case, accents, punctuation)", () => {
    const text = "## Café Müller\n- Number: 1\n";
    expect(save(text, card({ name: "CAFE MULLER" })).result).toBe("exists");
    expect(save(text, card({ name: "Café-Müller!" })).result).toBe("exists");
    expect(save(text, card({ name: "Café Bäcker" })).result).toBe("ok");
  });

  it("refuses a name that is taken and an empty name; a duplicate that is already there can be edited", () => {
    expect(save(NOTE, card({ name: "testpost" })).result).toBe("exists");
    const before = cardAt(NOTE, 1);
    expect(save(NOTE, { ...before, name: "App-Laden" }, before).result).toBe("exists");
    expect(save(NOTE, card({ name: "  " })).result).toBe("invalid");
    const two = "## Same\n- Number: 1\n\n## Same\n- Number: 2\n";
    const second = cardAt(two, 1);
    expect(save(two, { ...second, number: "3" }, second, "en").text).toBe(
      "## Same\n- Number: 1\n\n## Same\n- Number: 3\n",
    );
  });

  it("keeps CRLF and a missing last newline", () => {
    const crlf = "## A\r\n- Number: 1\r\n\r\n## B\r\n- Number: 2";
    const b = cardAt(crlf, 1);
    expect(save(crlf, { ...b, number: "3" }, b, "en").text).toBe("## A\r\n- Number: 1\r\n\r\n## B\r\n- Number: 3");
    expect(save(crlf, card({ name: "C", number: "4" }), undefined, "en").text).toBe(
      "## A\r\n- Number: 1\r\n\r\n## B\r\n- Number: 2\r\n\r\n## C\r\n- Number: 4\r\n",
    );
  });
});

describe("deleting a card", () => {
  it("removes one section only", () => {
    const r = remove(NOTE, cardAt(NOTE, 1));
    expect(r.result).toBe("ok");
    expect(r.text).toBe(NOTE.replace(/## Testpost[\s\S]*?\n\n/, ""));
  });

  it("refuses when any line of the section changed since the dialog (compare over the whole text)", () => {
    const before = cardAt(NOTE, 0);
    const edited = NOTE.replace("Eine Notiz von mir.", "Eine neue Notiz von mir.");
    expect(remove(edited, before)).toEqual({ text: edited, result: "conflict" });
  });

  it("does nothing for a card that is gone", () => {
    const before = cardAt(NOTE, 1);
    const gone = NOTE.replace(/## Testpost[\s\S]*?\n\n/, "");
    expect(remove(gone, before)).toEqual({ text: gone, result: "ok" });
  });

  it("the last card with text after it: stops at the next heading of any level", () => {
    const text =
      "# Karten\n\n## A\n- Number: 1\n\n## B\n- Number: 2\n- Type: Code 128\n\n### Hinweis\nBleibt stehen.\n\n# Ende\nAuch.\n";
    const r = remove(text, cardAt(text, 1));
    expect(r.text).toBe("# Karten\n\n## A\n- Number: 1\n\n### Hinweis\nBleibt stehen.\n\n# Ende\nAuch.\n");
  });

  it("deletes the right one of two with the same name", () => {
    const two = "## Same\n- Number: 1\n\n## Same\n- Number: 2\n";
    expect(remove(two, cardAt(two, 1)).text).toBe("## Same\n- Number: 1\n");
  });
});

describe("hostile input", () => {
  const hostile: Card = {
    name: "# Evil\n## Second\n![[secret]]",
    number: "1\n- Typ: App\n![[x.png]]\n[[Note]] `dv` %% <script>",
    type: "ean13",
    photo: "javascript:alert(1)//x.png",
  };

  it("stays in one section with no new lines, embeds or links", () => {
    const r = applyCardEdit("", { kind: "save", card: hostile }, "de", "Karten");
    expect(r.result).toBe("ok");
    expect(r.text.split("\n").filter((l) => l.startsWith("## ")).length).toBe(1);
    expect(r.text).not.toMatch(/\n!?\[\[/);
    const [c] = readCards(r.text);
    expect(c.photo).toBe("");
    expect(c.type).toBe("ean13");
  });

  it("reads a name or number that starts like Markdown back as typed", () => {
    const edit: CardEdit = { kind: "save", card: card({ name: "#1 Karte", number: "1. Platz" }) };
    expect(readCards(applyCardEdit("", edit, "en", "Cards").text)[0]).toMatchObject({
      name: "#1 Karte",
      number: "1. Platz",
    });
  });

  it("limits length", () => {
    const r = save("", card({ name: "x".repeat(500), number: "9".repeat(500) }));
    expect(readCards(r.text)[0].name.length).toBe(80);
    expect(readCards(r.text)[0].number.length).toBe(64);
  });
});

describe("QR cards (#413)", () => {
  const qr = (number: string) => ({ name: "Invented", number, type: "qr" as const, photo: "" });
  const first = (text: string) => readCards(text)[0];

  it("writes and reads the type QR in both languages", () => {
    for (const lang of ["de", "en"] as const) {
      const text = save("", qr("LP-0000-1111-2222"), undefined, lang).text;
      expect(text).toContain("- Type: QR".replace("Type", lang === "de" ? "Typ" : "Type"));
      expect(first(text)).toMatchObject({ number: "LP-0000-1111-2222", type: "qr" });
    }
  });

  it("keeps a long content of a QR card up to 2000 characters, while every other number stays at 64", () => {
    const long = "7".repeat(2500);
    expect(first(save("", qr(long)).text).number).toHaveLength(2000);
    expect(first(save("", { ...qr(long), type: "code128" }).text).number).toHaveLength(64);
  });

  // The way a read code takes: read from a picture, saved, read back from the note, shown full screen (encoded), read again.
  const NASTY = [
    "A::b %%c%% [[x]] [t](u) `code` \\`",
    "<a href=1> <!-- <%x -->",
    "data:text/html,x file:///x obsidian://open javascript:1 DATA:1",
    "010999\u001d21AB12\u001d",
    "two\nlines\r\n\tTab \u202e rtl \u200b zwsp",
    "# heading > quote - item 1. x | y",
    "100% %41 %u0041 %2520 100%",
    "![[img.png]] ![a](b)",
  ];

  it("keeps the content of a QR card exactly: save, read back, encode, read the picture again", () => {
    for (const raw of NASTY) {
      const text = save("", qr(raw)).text;
      const back = first(text);
      expect(back.number).toBe(raw.trim());
      const px = qrPixels(back.number, 3);
      expect(jsQR(px.data, px.width, px.height)?.data).toBe(raw.trim());
      // one line, nothing in it can act in the note
      const line = text.split("\n").find((l) => /^- (Nummer|Number):/.test(l)) ?? "";
      expect(line).not.toMatch(/\[\[|\]\(|`|<|::|%%|data:|file:|obsidian:|javascript:/i);
      expect([...line].some((c) => c.charCodeAt(0) < 32 || c === "\u202e")).toBe(false);
    }
  });

  it("keeps the content when the card is edited again without changing it, or only its name", () => {
    const raw = NASTY[0];
    const text = save("", qr(raw)).text;
    const again = save(text, { ...first(text), name: "Renamed" }, first(text));
    expect(again.result).toBe("ok");
    expect(first(again.text).number).toBe(raw);
  });

  it("writes a typed content that equals the escaped form of the stored one (the stored %5B, the user types a bracket)", () => {
    const text = save("", qr("%5B")).text;
    expect(first(text).number).toBe("%5B");
    const typed = save(text, { ...first(text), number: "[" }, first(text));
    expect(first(typed.text).number).toBe("[");
    const back = save(typed.text, { ...first(typed.text), number: "%5B" }, first(typed.text));
    expect(first(back.text).number).toBe("%5B");
  });

  it("rewrites the number when the type changes between QR and another type", () => {
    const text = save("", qr("A[[b]]%")).text;
    const to = save(text, { ...first(text), type: "code128" }, first(text)).text;
    expect(first(to)).toMatchObject({ type: "code128" });
    expect(first(to).number).not.toContain("%5B");
    const back = save(to, { ...first(to), type: "qr" }, first(to)).text;
    expect(first(back).number).toBe(first(to).number);
  });
});
