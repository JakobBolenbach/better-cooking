import { describe, expect, it } from "vitest";
import { applyCardEdit, cleanCard, imageTarget, parseCardType, readCards, type Card } from "../src/cardsNote";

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
const save = (text: string, c: Card, before?: Card, lang: "de" | "en" = "de") =>
  applyCardEdit(text, { kind: "save", card: c, before }, lang, "Karten");

describe("readCards", () => {
  it("reads number, type and photo, in either language", () => {
    expect(readCards(NOTE)).toEqual([
      { name: "Beispielmarkt", number: "4006381333931", type: "ean13", photo: "beispielmarkt.jpg" },
      { name: "Testpost", number: "12345678", type: "code128", photo: "" },
      { name: "App-Laden", number: "", type: "app", photo: "" },
    ]);
    const en = "## Shop\n- Number: 4006381333931\n- Type: EAN-13\n";
    expect(readCards(en)[0]).toMatchObject({ number: "4006381333931", type: "ean13" });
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

  it("knows a section without fields, ignores text before the first card and code fences", () => {
    const text = "# T\n## Leer\n```\n## kein Heading\n```\n### unter\n";
    expect(readCards(text).map((c) => c.name)).toEqual(["Leer"]);
  });

  it("reads CRLF notes and an unknown type as no type", () => {
    const c = readCards("## A\r\n- Number: 5\r\n- Type: QR\r\n")[0];
    expect(c).toMatchObject({ number: "5", type: "" });
  });
});

describe("parseCardType and imageTarget", () => {
  it("normalises type spellings", () => {
    expect(["EAN-13", "ean13", "EAN 13", "Code 128", "code128", "App", "app", "EAN-8", "x"].map(parseCardType)).toEqual(
      ["ean13", "ean13", "ean13", "code128", "code128", "app", "app", "ean8", ""],
    );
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

describe("applyCardEdit", () => {
  it("round trips: an edit changes only its card, all other text stays identical", () => {
    const before = readCards(NOTE)[1];
    const r = save(NOTE, { ...before, number: "87654321" }, before);
    expect(r.result).toBe("ok");
    expect(r.text).toBe(NOTE.replace("12345678", "87654321").replace("- Nummer: 87654321", "- Nummer: 87654321"));
  });

  it("keeps the user's own lines in the section, also PIN", () => {
    const before = readCards(NOTE)[0];
    const r = save(NOTE, { ...before, number: "5012345678900", type: "ean13" }, before);
    expect(r.text).toContain("- PIN: 0000\n![[beispielmarkt.jpg]]\nEine Notiz von mir.");
    expect(readCards(r.text)[0].number).toBe("5012345678900");
  });

  it("an unchanged save is byte-identical, whatever the label language", () => {
    const text = "## A\n* number: 1\n* TYP: ean13\n![[a.png|200]]\n";
    const c = readCards(text)[0];
    expect(save(text, c, c, "en").text).toBe(text);
  });

  it("adds a card at the end in the note language, with a title for a new note", () => {
    const r = save("", card({ name: "Neu", number: "42", type: "app" }));
    expect(r.text).toBe("# Karten\n\n## Neu\n- Nummer: 42\n- Typ: App\n");
    const en = applyCardEdit(
      NOTE,
      { kind: "save", card: card({ number: "7", type: "ean8", photo: "p.png" }) },
      "en",
      "Cards",
    );
    expect(en.text.startsWith(NOTE)).toBe(true);
    expect(en.text.slice(NOTE.length)).toBe("\n## Neu\n- Number: 7\n- Type: EAN-8\n![[p.png]]\n");
  });

  it("adds missing lines after the owned ones and removes emptied ones", () => {
    const before = readCards(NOTE)[2];
    const added = save(NOTE, { ...before, number: "99" }, before).text;
    expect(added).toContain("## App-Laden\n- Typ: App\n- Nummer: 99\n");
    const b1 = readCards(NOTE)[0];
    const cleared = save(NOTE, { ...b1, number: "", photo: "" }, b1).text;
    expect(cleared).toContain("## Beispielmarkt\n- Typ: EAN-13\n- PIN: 0000\nEine Notiz von mir.");
  });

  it("renames in place", () => {
    const before = readCards(NOTE)[1];
    const r = save(NOTE, { ...before, name: "Postfiliale" }, before);
    expect(r.text).toBe(NOTE.replace("## Testpost", "## Postfiliale"));
  });

  it("refuses when the card is not as the dialog saw it (compare and set)", () => {
    const before = readCards(NOTE)[1];
    const changed = NOTE.replace("12345678", "11111111");
    expect(save(changed, { ...before, number: "5" }, before)).toEqual({ text: changed, result: "conflict" });
    const gone = NOTE.replace(/## Testpost[\s\S]*?\n\n/, "");
    expect(save(gone, { ...before, number: "5" }, before).result).toBe("conflict");
  });

  it("refuses a name that is taken and an empty name", () => {
    expect(save(NOTE, card({ name: "testpost" })).result).toBe("exists");
    const before = readCards(NOTE)[1];
    expect(save(NOTE, { ...before, name: "App-Laden" }, before).result).toBe("exists");
    expect(save(NOTE, card({ name: "  " })).result).toBe("invalid");
  });

  it("removes one section only, with a conflict check", () => {
    const before = readCards(NOTE)[1];
    const r = applyCardEdit(NOTE, { kind: "remove", name: "Testpost", before }, "de", "Karten");
    expect(r.text).toBe(NOTE.replace(/## Testpost[\s\S]*?\n\n/, ""));
    const stale = applyCardEdit(
      NOTE,
      { kind: "remove", name: "Testpost", before: { ...before, number: "0" } },
      "de",
      "Karten",
    );
    expect(stale).toEqual({ text: NOTE, result: "conflict" });
    expect(applyCardEdit(NOTE, { kind: "remove", name: "Nope" }, "de", "Karten")).toEqual({ text: NOTE, result: "ok" });
  });

  it("keeps CRLF and a missing last newline", () => {
    const crlf = "## A\r\n- Number: 1\r\n\r\n## B\r\n- Number: 2";
    const b = readCards(crlf)[1];
    expect(save(crlf, { ...b, number: "3" }, b, "en").text).toBe("## A\r\n- Number: 1\r\n\r\n## B\r\n- Number: 3");
    expect(save(crlf, card({ name: "C", number: "4" }), undefined, "en").text).toBe(
      "## A\r\n- Number: 1\r\n\r\n## B\r\n- Number: 2\r\n\r\n## C\r\n- Number: 4\r\n",
    );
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
    const lines = r.text.split("\n");
    // title, blank, heading, number, type, trailing blank
    expect(lines.filter((l) => l.startsWith("## ")).length).toBe(1);
    expect(r.text).not.toContain("![[");
    expect(r.text).not.toMatch(/\n!?\[\[/);
    const [c] = readCards(r.text);
    expect(c.photo).toBe("");
    expect(c.type).toBe("ean13");
  });

  it("defuses a name or number that starts like Markdown, and reads it back as typed", () => {
    const c = cleanCard(card({ name: "- Karte", number: "-12" }));
    expect(c.name).toBe("\\- Karte");
    const text = applyCardEdit(
      "",
      { kind: "save", card: card({ name: "#1 Karte", number: "1. Platz" }) },
      "en",
      "Cards",
    ).text;
    expect(readCards(text)[0]).toMatchObject({ name: "#1 Karte", number: "1. Platz" });
  });

  it("limits length", () => {
    expect(cleanCard(card({ name: "x".repeat(500), number: "9".repeat(500) })).name.length).toBe(80);
  });
});
