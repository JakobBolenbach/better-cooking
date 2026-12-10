// The date forms a model answers with or the user types, made YYYY-MM-DD (ADR 0014, route 2).
import { describe, expect, it } from "vitest";
import {
  dateProblem,
  normTime,
  pickedDate,
  pickedTime,
  readAnswerDate,
  withReadableTime,
} from "../../src/receipts/dateForms";

const TODAY = "2026-12-09";
const read = (s: string) => readAnswerDate(s, TODAY);

describe("readAnswerDate", () => {
  it.each([
    ["2026-12-09", "2026-12-09"],
    ["2026-12-9", "2026-12-09"],
    ["09.12.2026", "2026-12-09"],
    ["9.12.26", "2026-12-09"],
    ["09.12.26", "2026-12-09"],
    ["2026/12/09", "2026-12-09"],
    ["25/11/2026", "2026-11-25"], // day first, as German receipts print it, when it is unambiguous
    ["09/09/2026", "2026-09-09"],
    ["09-12-2026", "2026-12-09"],
    [" 09.12.2026 ", "2026-12-09"],
    ["09 Dec 2026", "2026-12-09"],
    ["9. Dez. 2026", "2026-12-09"],
    ["9 Mai 2026", "2026-05-09"],
    ["3 März 2026", "2026-03-03"],
    ["3 Sept 2026", "2026-09-03"],
    ["10. Okt 26", "2026-10-10"],
    ["10.12.2026", "2026-12-10"], // tomorrow is still plausible
  ])("%s", (input, date) => expect(read(input)).toEqual({ date }));

  it("returns the time carried by the string", () => {
    expect(read("2026-12-09T18:42:00")).toEqual({ date: "2026-12-09", time: "18:42" });
    expect(read("2026-12-09T18:42:00Z")).toEqual({ date: "2026-12-09", time: "18:42" });
    expect(read("2026-12-09 8:05")).toEqual({ date: "2026-12-09", time: "08:05" });
    expect(read("09.12.2026 18:42 Uhr")).toEqual({ date: "2026-12-09", time: "18:42" });
    expect(read("09.12.2026, 18:42")).toEqual({ date: "2026-12-09", time: "18:42" });
  });

  it("drops a time that does not exist but keeps the date", () => {
    expect(read("2026-12-09T25:61:00")).toEqual({ date: "2026-12-09" });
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
    "9 Foo 2026",
  ])("%j stays invalid", (input) => expect(read(input)).toBeUndefined());

  it.each([
    "9999-12-31",
    "0150-01-01",
    "31.12.99",
    "26-12-09",
    "26-12-2026x",
    "01.01.1999",
    "11.12.2026",
    "2027-01-01",
  ])("%j is not plausible", (input) => expect(read(input)).toBeUndefined());

  it.each(["12/09/2026", "01/02/2026", "9/12/26"])("%j is ambiguous with slashes and not guessed", (input) =>
    expect(read(input)).toBeUndefined(),
  );

  it("knows a leap day", () => expect(read("29.02.2024")).toEqual({ date: "2024-02-29" }));
});

describe("normTime", () => {
  it("pads and checks", () => {
    expect([normTime("8:05"), normTime("18:42"), normTime(" 07:30 "), normTime("24:00"), normTime("noon")]).toEqual([
      "08:05",
      "18:42",
      "07:30",
      "",
      "",
    ]);
  });
});

describe("the picker values of the review head", () => {
  it("takes a picked date as it is", () => {
    expect(pickedDate("2026-12-04")).toBe("2026-12-04");
  });
  it("keeps a date that exists but is out of range, so it can be named", () => {
    expect(pickedDate("1999-12-04")).toBe("1999-12-04");
  });
  it.each(["", "2026-02-31", "0000-00-00", "garbage"])("maps %j to an empty date (the error state)", (v) => {
    expect(pickedDate(v)).toBe("");
  });
  it("takes a picked time and maps an empty one to no time", () => {
    expect(pickedTime("12:34")).toBe("12:34");
    expect(pickedTime("")).toBeUndefined();
    expect(pickedTime("25:00")).toBeUndefined();
  });
});

describe("dateProblem", () => {
  it.each([
    ["2026-12-04", undefined],
    ["2026-12-10", undefined],
    ["2026-12-11", "range"],
    ["1999-12-31", "range"],
    ["2000-01-01", undefined],
    ["", "missing"],
    ["2026-02-31", "missing"],
  ])("%j is %j", (d, why) => {
    expect(dateProblem(d, TODAY)).toBe(why);
  });
});

describe("withReadableTime", () => {
  it.each([
    ["12.34", "12:34"],
    ["8:05", "08:05"],
    ["99:12", undefined],
    ["", undefined],
  ])("turns the time %j into %j", (t, want) => {
    expect(withReadableTime({ time: t }).time).toBe(want);
  });
  it("returns the same receipt when the time is fine or absent", () => {
    const a = { time: "12:34" };
    const b = {};
    expect(withReadableTime(a)).toBe(a);
    expect(withReadableTime(b)).toBe(b);
  });
});

describe("a year under 100, as a date typed digit by digit passes it", () => {
  it("is a date that exists but out of range, not a missing date", () => {
    expect(pickedDate("0002-12-04")).toBe("0002-12-04");
    expect(dateProblem("0002-12-04", TODAY)).toBe("range");
    expect(pickedDate("0000-02-30")).toBe("");
  });
});
