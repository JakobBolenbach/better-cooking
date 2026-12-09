// The answer of the user's own AI to the pictures of a receipt (ADR 0014, route 2), checked as untrusted data: the first JSON object, only the
// known fields, numbers and dates parsed (a date in any common form, a missing one stays empty for the review), every text cut and made plain, the lines capped, the rest dropped. Fields that must never be kept (card
// digits, loyalty number, TSE data, cashier, address) are not read at all, and a line that is one of them is dropped. The result is only a
// proposal for the review (source `ai-photo`); it is never written directly. Pure, tested in tests/receipts/aiAnswer.test.ts with hostile answers.
import { findJsonObject } from "../ai";
import { safeChain } from "../receiptNote";
import { cutText } from "../lineEscape";
import { todayIso } from "../parse";
import { parseCents, parseQty } from "./amounts";
import { normTime, readAnswerDate } from "./dateForms";
import type { Payment, Receipt, ReceiptLine } from "./types";

export const MAX_AI_LINES = 200;
const MAX_NAME = 120;
const MAX_EURO = 100_000;
const PAYMENTS: Payment[] = ["cash", "card", "credit", "other"];

export type AiAnswerFailure = "json" | "error" | "total" | "lines";
export type AiAnswerResult = { ok: true; receipt: Receipt } | { ok: false; reason: AiAnswerFailure; detail?: string };

/** Words that make a line one of the head, the card, the payment or the footer of the bon and no purchase (letters on both sides decide: `Str.` is a word, `Rust` has no `ust`). */
const WORDS = [
  "tse",
  "seriennummer",
  "signatur",
  "transaktions?",
  "kartennr\\.?",
  "kartennummer",
  "kundenkarte",
  "kundennr\\.?",
  "kundennummer",
  "bonus-?nr\\.?",
  "payback",
  "iban",
  "kartenzahlung",
  "girocard",
  "visa",
  "mastercard",
  "terminal-?id",
  "trace-?nr\\.?",
  "bediente?r?",
  "kassierer(?:in)?",
  "kasse",
  "\\p{L}*str\\.",
  "\\p{L}*stra(?:ß|ss)e",
  "tel\\.?",
  "telefon",
  "steuer-?nr\\.?",
  "ust(?:-?id(?:nr)?)?\\.?",
  "filiale",
  "bon-?nr\\.?",
  "beleg-?nr\\.?",
];
const NOT_A_PURCHASE = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${WORDS.join("|")})(?![\\p{L}\\p{N}])|(?<!\\d)\\d{5}\\s+\\p{Lu}\\p{L}{2,}`,
  "iu",
);

/** Text of an answer as one plain line: no control or format characters, no runs of 8 or more digits (EAN, card or account numbers), capped. */
function plain(x: unknown, max: number): string {
  if (typeof x !== "string") return "";
  const t = x
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, " ")
    .replace(/\d(?:[\s-]?\d){7,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cutText(t, max).trim();
}

/** Euros of a number or a string ("3,16") to whole cents; undefined for anything else, NaN, Infinity or above 100,000 EUR. */
function cents(x: unknown): number | undefined {
  if (typeof x === "number") return Number.isFinite(x) && Math.abs(x) <= MAX_EURO ? Math.round(x * 100) : undefined;
  if (typeof x !== "string" || x.length > 20) return undefined;
  const c = parseCents(x);
  return c !== undefined && Math.abs(c) <= MAX_EURO * 100 ? c : undefined;
}

function qtyOf(x: unknown): number | undefined {
  const v = typeof x === "number" ? x : typeof x === "string" ? parseQty(x) : undefined;
  return v !== undefined && Number.isFinite(v) && v > 0 && v < 10_000 ? Math.round(v * 1000) / 1000 : undefined;
}

const rec = (x: unknown): Record<string, unknown> => (x && typeof x === "object" ? (x as Record<string, unknown>) : {});

function lineOf(raw: unknown): ReceiptLine | undefined {
  const o = rec(raw);
  const name = plain(o.name, MAX_NAME);
  if (NOT_A_PURCHASE.test(name)) return undefined;
  const total = cents(o.total);
  const deposit = cents(o.deposit);
  if (!total && !deposit) return undefined;
  if (!name && !(total !== undefined && total < 0)) return undefined;
  const qty = qtyOf(o.qty);
  const unitCents = cents(o.unitPrice);
  const discount = cents(o.discount);
  const unit = plain(o.unit, 12)
    .replace(/[^\p{L}.]/gu, "")
    .slice(0, 6);
  const vat = typeof o.vat === "string" && /^[A-Za-z]$/.test(o.vat.trim()) ? o.vat.trim().toUpperCase() : undefined;
  return {
    name,
    ...(qty !== undefined ? { qty } : {}),
    ...(qty !== undefined && unit ? { unit } : {}),
    ...(unitCents !== undefined ? { unitCents: Math.abs(unitCents) } : {}),
    // The prompt asks for the printed amount; a bill's line total is the amount after its discount (billLayout.ts), so the sum check and the review agree.
    ...(total !== undefined ? { totalCents: discount ? total - Math.abs(discount) : total } : {}),
    ...(discount ? { discountCents: -Math.abs(discount) } : {}),
    ...(deposit ? { depositCents: Math.abs(deposit) } : {}),
    ...(vat ? { vat } : {}),
    pack: "",
    item: "",
    kind: "",
  };
}

/** The receipt in an answer, or why there is none. `model`: the AI model, which becomes the `parser` of the note. `today` (YYYY-MM-DD) bounds a plausible date. */
export function receiptFromAnswer(text: string, model: string, today = todayIso()): AiAnswerResult {
  const o = findJsonObject(text);
  if (!o) return { ok: false, reason: "json" };
  if (typeof o.error === "string" && !Array.isArray(o.lines))
    return { ok: false, reason: "error", detail: plain(o.error, 160) };
  // No date, or one that cannot be read, is no failure: the review shows the field empty and marked, and saving waits for a typed date.
  const read = typeof o.date === "string" ? readAnswerDate(o.date, today) : undefined;
  const date = read?.date ?? "";
  const total = cents(o.total);
  if (total === undefined || total <= 0) return { ok: false, reason: "total" };
  const lines = (Array.isArray(o.lines) ? o.lines : [])
    .slice(0, MAX_AI_LINES * 2)
    .map(lineOf)
    .filter((l): l is ReceiptLine => !!l);
  if (!lines.length) return { ok: false, reason: "lines" };
  const time = (typeof o.time === "string" ? normTime(o.time) : "") || read?.time;
  const payment = [
    ...new Set(
      (Array.isArray(o.payment) ? o.payment : [o.payment]).filter((p): p is Payment => PAYMENTS.includes(p as Payment)),
    ),
  ];
  return {
    ok: true,
    receipt: {
      chain: safeChain(typeof o.chain === "string" ? plain(o.chain, 60) : ""),
      date,
      ...(time ? { time } : {}),
      totalCents: total,
      payment,
      lines: lines.slice(0, MAX_AI_LINES),
      vatTable: [],
      parser: plain(model, 60) || "ai",
    },
  };
}
