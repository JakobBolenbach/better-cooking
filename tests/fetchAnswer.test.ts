import { describe, expect, it } from "vitest";
import { decide, noticeKind, type Answer, type NoticeKind, type Outcome } from "../src/fetchAnswer";

describe("which notice opens", () => {
  it.each([
    [false, false, "first"],
    [true, false, "second"],
    [true, true, "back"],
    [false, true, "back"],
  ] as const)("confirmed %s, back %s -> %s", (confirmed, back, kind) => {
    expect(noticeKind(confirmed, back)).toBe(kind);
  });
});

type Row = [string, NoticeKind, Answer, Omit<Outcome, "close">];
const rows: Row[] = [
  [
    "first, yes, box ticked",
    "first",
    { yes: true, auto: true, reference: true },
    { confirm: { auto: true, reference: true }, run: true },
  ],
  [
    "first, yes, box unticked",
    "first",
    { yes: true, auto: false, reference: false },
    { confirm: { auto: false, reference: false }, run: true },
  ],
  [
    "first, yes, no box",
    "first",
    { yes: true, auto: true },
    { confirm: { auto: true, reference: undefined }, run: true },
  ],
  ["first, no", "first", { yes: false }, { run: false }],
  ["second, yes, ticked", "second", { yes: true, reference: true }, { reference: true, run: true }],
  ["second, yes, unticked", "second", { yes: true, reference: false }, { reference: false, run: true }],
  ["second, no reference prices", "second", { yes: false }, { reference: false, run: true }],
  ["second, yes without a box", "second", { yes: true }, { run: true }],
  ["back, allow (no box, the button is the consent)", "back", { yes: true }, { reference: true, run: false }],
  ["back, allow ignores a stale false", "back", { yes: true, reference: false }, { reference: true, run: false }],
  ["back, cancel", "back", { yes: false }, { run: false }],
];

describe("what an answer saves and starts", () => {
  it.each(rows)("%s", (_name, kind, answer, want) => {
    expect(decide(kind, answer)).toEqual({ ...want, close: true });
  });
});
