// The Obsidian side of the AI route for receipts (ADR 0014, route 2): what the settings know about the user's own AI, the strips from the real decoders and
// the one request. It runs only when the user clicks "Read with my AI"; the page names the provider before that. The request goes through the same
// path as every other request to the own AI (aiRequest, the key bound to its address, the answer read by aiAnswer). The price comparison switch (ADR 0020)
// does not matter here: a receipt is not price comparison. Without a retry: the usual second try without `temperature` (sendAi) is not used, because it would
// send the pictures twice. The request carries `temperature: 0` unless this session learned that the model refuses it; a refusal is remembered, the user's next
// click then goes without it. An answer cut off at the output limit has its own message. On a phone the request is held to 6 MB (a desktop: 12 MB). Tested with fakes in tests/receiptsAi.test.ts and tests/receiptVision.test.ts.
import { Platform } from "obsidian";
import { aiAnswer, aiRequest, aiReady, rejectsTemperature, type AiSettings } from "./ai";
import { aiTimeLimit, rememberNoTemperature, sendOnce, temperatureAllowed } from "./aiImport";
import { aiKeyNeeded, currentPreset, OTHER_PRESET, presetName } from "./aiPresets";
import { answerTruncated, visionSupport, visionContent } from "./aiVision";
import { errorText } from "./failedText";
import { tr } from "./i18n";
import { imageRasters } from "./imageRaster";
import { pdfRasters } from "./pdfRaster";
import { RECEIPT_INSTRUCTIONS, receiptUserText } from "./receipts/aiPrompt";
import { MIME, fileKind } from "./receiptFile";
import type { ReceiptVision, VisionInfo } from "./receiptsAi";
import { MAX_REQUEST_BYTES, stripsOf, type Strip } from "./receiptStrips";
import type { Settings } from "./settings";

/** What the plugin gives: the settings, the AI settings and the key bound to their address (null when there is none or it belongs to another provider). */
export interface VisionHost {
  /**
   * The AI the receipt goes to in one piece (src/aiService.ts `target`): its settings in the flat shape, address and model, and
   * its key; or why there is none (a chosen AI that is gone or not ready). Without an id the AI an action uses without a choice.
   */
  target: (aiId: string | undefined) => { ok: true; u: VisionTarget } | { ok: false; message: string };
}

/** One AI as the request needs it. */
export interface VisionTarget {
  settings: Pick<Settings, "aiProvider" | "aiEndpoint" | "aiModel" | "aiPreset">;
  ai: AiSettings;
  key: string | null;
}

/** The provider by name: the preset's product name; for an address of the user's own, its host. */
export function providerOf(s: Pick<Settings, "aiProvider" | "aiEndpoint" | "aiPreset">, ai: AiSettings): string {
  const preset = currentPreset(s);
  if (preset.id !== OTHER_PRESET) return presetName(preset);
  try {
    return (
      new URL(ai.endpoint.trim() || (ai.provider === "anthropic" ? "https://api.anthropic.com" : "")).host ||
      tr("setAiOther")
    );
  } catch {
    return tr("setAiOther");
  }
}

/** What the page says before the click about the AI `aiId`: the same words for any AI. A chosen AI that is gone counts as none set up. */
export function visionInfo(h: VisionHost, aiId: string | undefined): VisionInfo {
  const t = h.target(aiId);
  return t.ok ? infoOf(t.u) : { state: "none", provider: "", model: "", unsure: false };
}

function infoOf({ settings: s, ai, key }: VisionTarget): VisionInfo {
  const base = { provider: providerOf(s, ai), model: ai.model.trim() };
  if (!aiReady(ai, !!key, aiKeyNeeded(s))) return { ...base, state: "none", unsure: false };
  const support = visionSupport(s);
  return { ...base, state: support === "no" ? "no-images" : "ready", unsure: support === "unknown" };
}

/** The most bytes of strips in one request: half on a phone, where memory is tighter. */
export const MOBILE_REQUEST_BYTES = 6_000_000;
const requestBytes = (): number => (Platform?.isMobile ? MOBILE_REQUEST_BYTES : MAX_REQUEST_BYTES);

/** One request with the strips; the text of the answer or a message in the UI language. */
export async function askWithStrips({ ai, key }: VisionTarget, strips: Strip[]) {
  const content = visionContent(ai.provider, strips, receiptUserText(strips.length));
  const request = aiRequest(ai, key, content, RECEIPT_INSTRUCTIONS, 8192, temperatureAllowed(ai));
  const sent = await sendOnce(request, aiTimeLimit(ai));
  if ("failed" in sent)
    return {
      ok: false as const,
      message: sent.late ? sent.failed : tr("noConnection", { error: errorText(sent.failed, 80) }),
    };
  if (ai.provider === "openai" && rejectsTemperature(sent.status, sent.json)) rememberNoTemperature(ai);
  if (sent.status >= 200 && sent.status < 300 && answerTruncated(ai.provider, sent.json))
    return { ok: false as const, message: tr("receiptsAiTooLong") };
  const a = aiAnswer(ai.provider, sent.status, sent.json);
  return a.ok ? { ok: true as const, text: a.text, model: ai.model } : a;
}

export function receiptVision(h: VisionHost): ReceiptVision {
  return {
    info: (aiId) => visionInfo(h, aiId),
    open: (aiId) => {
      // The AI is taken here, in one piece: the strips are cut later, and the settings may change meanwhile.
      const t = h.target(aiId);
      return t.ok ? { ok: true, info: infoOf(t.u), ask: (strips) => askWithStrips(t.u, strips) } : t;
    },
    strips: async (what) => {
      if (what.kind === "pdf") {
        const rasters = await pdfRasters(what.data);
        return rasters ? stripsOf(rasters, requestBytes()) : { ok: false, reason: "pdfDraw" };
      }
      const kind = fileKind(what.data);
      const rasters = kind && kind !== "pdf" ? await imageRasters(what.data, MIME[kind]) : undefined;
      return rasters ? stripsOf(rasters, requestBytes()) : { ok: false, reason: "decode" };
    },
  };
}
