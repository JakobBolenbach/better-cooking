// Reading a receipt from its pictures with the user's own AI (ADR 0014, route 2), the order of work and nothing else: check that an AI that takes
// pictures is set up (else no request), cut the pictures into strips, one request, check the answer. The platform parts are given in (`ReceiptVision`,
// src/receiptVision.ts), so a test uses fakes. The caller runs this only on the user's click; there is no retry, a second request is a second click.
import { tr, type Key } from "./i18n";
import { receiptFromAnswer, type AiAnswerFailure } from "./receipts/aiAnswer";
import type { Receipt } from "./receipts/types";
import { withinCaps, type Strip, type StripFailure, type StripsResult } from "./receiptStrips";

/** What the page says before the click, and whether the click can do anything. */
export interface VisionInfo {
  state: "ready" | "none" | "no-images";
  /** The provider as the user knows it (a product name or the host of their own address). */
  provider: string;
  model: string;
  /** The model may not take pictures (a local or own server): the request goes, and the provider's answer says. */
  unsure: boolean;
}

export type Pictured = { kind: "pdf" | "image"; data: ArrayBuffer };

/** The AI of one click, fixed in one piece (address, model and key of one AI): what the page said of it, and the request. */
export type VisionRun =
  | {
      ok: true;
      info: VisionInfo;
      /** One request with the strips; the answer's text and the model that gave it, or a message in the UI language. */
      ask: (strips: Strip[]) => Promise<{ ok: true; text: string; model: string } | { ok: false; message: string }>;
    }
  | { ok: false; message: string };

/** The platform side of the route. `aiId`: the AI the user chose for the action (ADR 0022); undefined: none was offered. */
export interface ReceiptVision {
  /** What the page says before the click, for the AI `aiId`. */
  info: (aiId: string | undefined) => VisionInfo;
  /** Fixes the AI of the click; call it before the first await. A chosen AI that is gone or not ready gives a message. */
  open: (aiId: string | undefined) => VisionRun;
  strips: (what: Pictured) => Promise<StripsResult | { ok: false; reason: "pdfDraw" }>;
}

const STRIP_KEYS: Record<StripFailure | "pdfDraw", Key> = {
  decode: "receiptsAiDecode",
  tooTall: "receiptsAiTooTall",
  tooBig: "receiptsAiTooBig",
  empty: "receiptsAiDecode",
  pdfDraw: "receiptsAiPdfDraw",
};

const ANSWER_KEYS: Record<AiAnswerFailure, Key> = {
  json: "receiptsAiNoJson",
  error: "receiptsAiNotReceipt",
  total: "receiptsAiNoTotal",
  lines: "receiptsAiNoLines",
};

/** Why the click cannot do anything now, in words; undefined when it can. */
export function visionBlock(info: VisionInfo): string | undefined {
  if (info.state === "none") return tr("receiptsAiNone");
  if (info.state === "no-images") return tr("receiptsAiNoImages", { provider: info.provider, model: info.model });
  return undefined;
}

export async function readWithVision(
  vision: ReceiptVision | undefined,
  what: Pictured,
  /** The AI the user chose for this click; the request goes to this one and no other, whatever the settings do meanwhile. */
  aiId: string | undefined,
): Promise<{ ok: true; receipt: Receipt } | { ok: false; message: string }> {
  const run = vision?.open(aiId);
  if (!vision || !run) return { ok: false, message: tr("receiptsAiNone") };
  if (!run.ok) return { ok: false, message: run.message };
  const block = visionBlock(run.info);
  if (block) return { ok: false, message: block };
  const strips = await vision.strips(what);
  if (!strips.ok) return { ok: false, message: tr(STRIP_KEYS[strips.reason]) };
  if (!withinCaps(strips.strips)) return { ok: false, message: tr("receiptsAiTooBig") };
  const answer = await run.ask(strips.strips);
  if (!answer.ok) return { ok: false, message: answer.message };
  const r = receiptFromAnswer(answer.text, answer.model);
  if (r.ok) return r;
  return { ok: false, message: tr(ANSWER_KEYS[r.reason], { reason: r.detail ?? "" }) };
}
