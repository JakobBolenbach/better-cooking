import { describe, expect, it } from "vitest";
import { cardsDe } from "../src/strings/cardsDe";
import { cardsEn } from "../src/strings/cardsEn";

// A QR content that is typed goes through the same UTF-8 encoding as a read one, so for a code that was refused because of its
// encoding nothing typed can reproduce it: the two messages must send the user to the photo or the store's app, never to typing.
describe("messages for a QR code that is refused for its encoding", () => {
  it.each([
    ["en", cardsEn, /type|typed/i, /photo/, /app/],
    ["de", cardsDe, /tipp|eingetippt/i, /Foto/, /App/],
  ] as const)("%s: no advice to type, a way that works", (_lang, strings, typing, photo, app) => {
    for (const key of ["cardReadQrEncoding", "cardReadQrUnchecked"] as const) {
      const text = strings[key];
      expect(text, key).toMatch(photo);
      expect(text, key).toMatch(app);
      // the only mention of typing is the warning that it does not help
      const advice = text.split(/(?<=\.) /).filter((s) => typing.test(s));
      for (const s of advice) expect(s, key).toMatch(/other bytes|same bytes|andere Bytes|dieselben Bytes/);
    }
  });
});
