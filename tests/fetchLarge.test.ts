import { describe, expect, it } from "vitest";
import { trIn } from "../src/i18n";
import { barModel } from "../src/fetchBar";
import { chainTargets } from "../src/chainUse";
import {
  closedEntry,
  idleAnswer,
  isLarge,
  largeQuestionParagraphs,
  largeStateOf,
  targetsForRun,
  type LargeState,
} from "../src/fetchLarge";
import type { Ended, LargeTries } from "../src/largeBudget";
import type { CatalogHeader } from "../src/priceCatalogHeader";
import { formatCatalog } from "../src/priceCatalogWrite";

const STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n\n## Lidl Musterstadt\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n- Region: 901\n\n## Lidl ohne Markt\n- Chain: lidl\n\n## Hand\n- Place: Köln\n";
const targets = (text = STORES) => chainTargets(text, {}, "2026-12-02");

describe("which chains a run touches", () => {
  it("knows the chains with one big download; two stores of Lidl are one chain", () => {
    expect(targets().map((t) => [t.name, isLarge(t)])).toEqual([
      ["Aldi Nord", false],
      ["Lidl", true],
    ]);
  });
  it("a run without `large` (the button, an automatic fetch) never touches them, one with it touches only them", () => {
    expect(targetsForRun(targets(), undefined).map((t) => t.name)).toEqual(["Aldi Nord"]);
  });
  it("a run with `large` is bound to that chain, exactly one, and never a chain that is current or unknown", () => {
    expect(targetsForRun(targets(), "lidl").map((t) => t.name)).toEqual(["Lidl"]);
    expect(targetsForRun(targets(), "aldi-nord")).toEqual([]);
    expect(targetsForRun(targets(), "gone")).toEqual([]);
    expect(targetsForRun(targets(), "lidl", () => "current")).toEqual([]);
    expect(targetsForRun(targets(), "lidl", () => "today")).toEqual([]);
    expect(targetsForRun(targets(), "lidl", () => "again").map((t) => t.name)).toEqual(["Lidl"]);
  });
  it("two Lidl stores of different regions are still one chain with one representative market and one flyer (#326)", () => {
    const two = STORES.replace(
      "## Lidl ohne Markt\n- Chain: lidl",
      "## Lidl Zwilling\n- Chain: lidl\n- Market: DE90002 · Lidl, Nebenstr. 1, 12345 Musterstadt\n- Region: 902",
    );
    const lidl = targets(two).find((t) => t.id === "lidl")!;
    expect(lidl.candidates.map((m) => [m.id, m.region])).toEqual([
      ["DE90001", "901"],
      ["DE90002", "902"],
    ]);
    expect(lidl.market).toMatchObject({ id: "DE90001", region: "901" });
    expect(targetsForRun(targets(two), "lidl")).toHaveLength(1);
  });
});

describe("the bar's model", () => {
  it("keeps the Lidl store out of the normal buttons and names its size, hosts and whether a flyer is due", () => {
    const m = barModel(STORES, {}, "2026-12-02");
    expect(m.fetchable).toBe(1);
    expect(m.withChain).toBe(2);
    expect(m.missing).toEqual(["Aldi Nord"]);
    expect(m.large).toEqual({
      names: ["Lidl"],
      mb: 70,
      hosts: ["www.lidl.de", "endpoints.leaflets.schwarz", "assets.leaflets.schwarz"],
      due: true,
      again: false,
      today: false,
      target: "lidl",
    });
  });
  describe("'read again' and the main button", () => {
    const offer = {
      product: "Beispiel Obst a",
      brand: "",
      price: 1.99,
      amount: "1 kg",
      unitPrice: "",
      from: "2026-11-30",
      until: "2026-12-05",
      id: "o1",
    };
    const note = (extra: Partial<CatalogHeader>, withOffers = false) =>
      formatCatalog(
        {
          header: {
            chain: "lidl",
            format: "chain",
            market: "DE90001",
            region: "901",
            sources: [],
            misses: [],
            parser: "lidl@1",
            ...extra,
          },
          offers: withOffers ? [offer] : [],
          regular: [],
        },
        "Lidl",
        "en",
      );
    const model = (extra: Partial<CatalogHeader>, today = "2026-12-02", withOffers = false) =>
      barModel(STORES, { lidl: note(extra, withOffers) }, today).large;
    const CURRENT = "aktionsprospekt-30-11-2026-05-12-2026-reg901";
    const LAST = "aktionsprospekt-23-11-2026-28-11-2026-reg901";
    const yesterday = { day: "2026-12-01", result: "ok" as const };
    const today = { day: "2026-12-02", result: "ok" as const };
    const week = { from: "2026-11-30", until: "2026-12-05" };
    const read = { flyer: CURRENT, tried: `${CURRENT}@lidl@1`, fetched: "2026-12-01T09:00", week };

    it("before a flyer was read only the main button is due", () => {
      expect(model({})).toMatchObject({ due: true, again: false, today: false });
    });
    it("a flyer of this week that was read and not accepted: only 'read again', never both buttons (the main one would ask for the size and download nothing)", () => {
      expect(model({ tried: `${CURRENT}@lidl@1`, attempt: yesterday })).toMatchObject({
        due: false,
        again: true,
        today: false,
      });
    });
    it("a flyer that was read and whose offers are in the note ends the matter for the week: no button at all", () => {
      expect(model({ ...read, attempt: yesterday }, "2026-12-02", true)).toMatchObject({
        due: false,
        again: false,
        today: false,
      });
      expect(model({ ...read, attempt: yesterday }, "2026-12-04", true)).toMatchObject({ due: false, again: false });
    });
    it("`today` only when the day's record closes the file (a body, a refusal, a body over the cap, two transfers without an answer); after one transfer without an answer the one repeat is offered as 'read again'", () => {
      const extra = { tried: `${CURRENT}@lidl@1`, attempt: today };
      const idle = (body: boolean) => barModel(STORES, { lidl: note(extra) }, "2026-12-02", body).large;
      expect(idle(true)).toMatchObject({ again: false, today: true });
      expect(idle(false)).toMatchObject({ again: true, today: false, target: "lidl" });
    });
    it("no flyer remembered (the first try was refused or over the cap): today's closed file is `today`, an open one stays `due`", () => {
      const chain = targets()[1].chain!;
      const text = note({ attempt: today });
      expect(largeStateOf(text, chain, "2026-12-02", true)).toBe("today");
      expect(largeStateOf(text, chain, "2026-12-02", false)).toBe("due");
      expect(largeStateOf(note({ attempt: yesterday }), chain, "2026-12-02", true)).toBe("due");
    });
    it("a flyer that was read and accepted but whose offers are gone from the note is offered anew by 'read again'", () => {
      expect(model({ ...read, attempt: yesterday })).toMatchObject({ due: false, again: true });
    });
    it("on the day it was read and not accepted there is no button, and the line says a new try is possible tomorrow", () => {
      expect(model({ tried: `${CURRENT}@lidl@1`, attempt: today })).toMatchObject({
        due: false,
        again: false,
        today: true,
      });
    });
    it("a flyer of a past week: the main button is due and there is no 'read again'", () => {
      expect(model({ tried: `${LAST}@lidl@1`, attempt: yesterday })).toMatchObject({ again: false, due: true });
      expect(
        model({
          flyer: LAST,
          tried: `${LAST}@lidl@1`,
          fetched: "2026-11-25T09:00",
          week: { from: "2026-11-23", until: "2026-11-28" },
          attempt: { day: "2026-11-25", result: "ok" },
        }),
      ).toMatchObject({ again: false, due: true });
    });
    it("a flyer that was read by an older parser is not 'read this week': the main button is due", () => {
      expect(model({ tried: `${CURRENT}@lidl@0`, attempt: yesterday })).toMatchObject({ again: false, due: true });
    });
    it("on the Sunday after the flyer's week there is no 'read again' (no flyer is listed then, a download would find none)", () => {
      const sunday = "2026-12-06";
      const before = { tried: `${CURRENT}@lidl@1`, attempt: { day: "2026-12-04", result: "ok" as const } };
      expect(model(before, sunday)?.again).toBe(false);
      expect(model(before, "2026-12-07")?.again).toBe(false);
    });
    it("when the week of the flyer that was read cannot be told there is no wrong claim: the main button is due", () => {
      expect(model({ tried: "aktionsprospekt-x@lidl@1", attempt: yesterday })).toMatchObject({
        again: false,
        due: true,
      });
    });
    it("fresh offers of an older parser or without a remembered flyer need no button", () => {
      expect(model({ fetched: "2026-12-01T09:00", week, attempt: yesterday }, "2026-12-02", true)).toMatchObject({
        due: false,
        again: false,
      });
    });
    it("with several Lidl stores there is one chain, one note and so one button (#326: no stores of different regions to mix up)", () => {
      const two =
        "# Stores\n\n## Lidl A\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n- Region: 901\n\n## Lidl B\n- Chain: lidl\n- Market: DE90002 · Lidl, Beispielstr. 21, 12345 Musterstadt\n- Region: 901\n";
      const m = barModel(two, { lidl: note({ tried: `${CURRENT}@lidl@1`, attempt: yesterday }) }, "2026-12-02").large;
      expect(m).toMatchObject({ names: ["Lidl"], due: false, again: true, today: false, target: "lidl" });
    });
  });
  it("has no large part without a Lidl store with a market", () => {
    expect(
      barModel(
        "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n",
        {},
        "2026-12-02",
      ).large,
    ).toBeUndefined();
  });
});

describe("a chain that is not asked for: the answer and the summary line", () => {
  const day = "2026-12-02";
  const file = (ended: Ended, transfers = 1): LargeTries => ({
    "https://example.test/flyer.pdf": { day, transfers, ended },
  });
  const reasons: [string, LargeTries, string][] = [
    ["body", file("body"), "spentBody"],
    ["refused", file("refused"), "spentRefused"],
    ["tooLarge", file("tooLarge"), "spentTooLarge"],
    ["twice", file("none", 2), "spentTwice"],
  ];

  it.each(reasons)("a closed day (%s) says why, in the answer and in the line", (why, tries, flyer) => {
    expect(idleAnswer("today", tries, day)).toEqual({ kind: "spent", why });
    const entry = closedEntry(targets(), "lidl", () => "today", tries, day);
    expect(entry).toMatchObject({ name: "Lidl", flyer, offers: 0, regular: 0, outcome: { status: "partial" } });
  });

  it("a flyer that is current gives no reason and no line, whatever the record holds", () => {
    expect(idleAnswer("current", file("body"), day)).toEqual({ kind: "current" });
    expect(idleAnswer(undefined, file("body"), day)).toEqual({ kind: "current" });
    expect(closedEntry(targets(), "lidl", () => "current", file("body"), day)).toBeUndefined();
  });

  it("a day that is not closed gives no line: a state other than today, an empty record, a transfer that left the one repeat", () => {
    for (const state of ["due", "again"] as LargeState[]) {
      expect(closedEntry(targets(), "lidl", () => state, file("body"), day)).toBeUndefined();
    }
    expect(idleAnswer("today", {}, day)).toEqual({ kind: "current" });
    expect(closedEntry(targets(), "lidl", () => "today", {}, day)).toBeUndefined();
    expect(closedEntry(targets(), "lidl", () => "today", file("none", 1), day)).toBeUndefined();
  });

  it("a chain that is unknown or no big-download one has no line", () => {
    expect(closedEntry(targets(), "nope", () => "today", file("body"), day)).toBeUndefined();
    expect(closedEntry(targets(), "aldi-nord", () => "today", file("body"), day)).toBeUndefined();
  });
});

describe("the Lidl size question names Wi-Fi once", () => {
  const wifi = /WLAN|Wi-Fi/g;
  for (const lang of ["de", "en"] as const) {
    it(`${lang}: on a phone the question has the memory line and the word stands once, the facts stay`, () => {
      const paragraphs = largeQuestionParagraphs(lang, true, "83");
      expect(paragraphs).toHaveLength(2);
      expect(paragraphs[1]).toBe(trIn(lang, "fetchLargeMemory"));
      expect(paragraphs[0]).toContain("83");
      expect(paragraphs[0].match(wifi)).toBeNull();
      expect(paragraphs.join(" ").match(wifi)).toHaveLength(1);
    });
    it(`${lang}: on a computer the text still carries the Wi-Fi advice, once, and no memory line`, () => {
      const paragraphs = largeQuestionParagraphs(lang, false, "83");
      expect(paragraphs).toHaveLength(1);
      expect(paragraphs[0].match(wifi)).toHaveLength(1);
      expect(paragraphs[0]).toContain(
        lang === "de" ? "Am besten im WLAN: Mit mobilen Daten" : "Best on Wi-Fi: on mobile data",
      );
    });
  }
});
