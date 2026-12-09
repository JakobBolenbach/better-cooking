// The date forms a model answers with, made YYYY-MM-DD (ADR 0014, route 2).
import { describe, expect, it } from "vitest";
import { readAnswerDate } from "../../src/receipts/dateForms";

describe("readAnswerDate", () => {
  it.each([
    ["2026-12-09", "2026-12-09"],
    ["2026-12-9", "2026-12-09"],
    ["09.12.2026", "2026-12-09"],
    ["9.12.26", "2026-12-09"],
    ["09.12.26", "2026-12-09"],
    ["2026/12/09", "2026-12-09"],
    ["09/12/2026", "2026-12-09"], // day first, as German receipts print it
    ["03/04/2026", "2026-04-03"],
    ["09-12-2026", "2026-12-09"],
    [" 09.12.2026 ", "2026-12-09"],
    ["09 Dec 2026", "2026-12-09"],
  ])("%s", (input, date) => expect(readAnswerDate(input)).toEqual({ date }));

  it("returns the time carried by the string", () => {
    expect(readAnswerDate("2026-12-09T18:42:00")).toEqual({ date: "2026-12-09", time: "18:42" });
    expect(readAnswerDate("2026-12-09T18:42:00Z")).toEqual({ date: "2026-12-09", time: "18:42" });
    expect(readAnswerDate("2026-12-09 8:05")).toEqual({ date: "2026-12-09", time: "08:05" });
    expect(readAnswerDate("09.12.2026 18:42 Uhr")).toEqual({ date: "2026-12-09", time: "18:42" });
    expect(readAnswerDate("09.12.2026, 18:42")).toEqual({ date: "2026-12-09", time: "18:42" });
  });

  it("drops a time that does not exist but keeps the date", () => {
    expect(readAnswerDate("2026-12-09T25:61:00")).toEqual({ date: "2026-12-09" });
  });

  it.each([
    "",
    "2026-13-45",
    "31.02.2026",
    "29.02.2027",
    "2026-12-32",
    "0.0.26",
    "tomorrow",
    "09.12.",
    "2026-12",
    "12/09/2026x",
  ])("%j stays invalid", (input) => expect(readAnswerDate(input)).toBeUndefined());

  it("knows a leap day", () => expect(readAnswerDate("29.02.2028")).toEqual({ date: "2028-02-29" }));
});
