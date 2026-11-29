// Connection test for the own AI (#197), pure: the small request and the reading of the answer. The request itself
// goes through the same code as an import (sendAi in src/aiImport.ts), and only when the user clicks the button.
import { aiRequest, answerText, type AiSettings } from "./ai";
import { tr } from "./i18n";

export type TestKind =
  | "ok"
  | "needModel"
  | "needKey"
  | "key"
  | "model"
  | "address"
  | "unreachable"
  | "noJson"
  | "empty"
  | "limit"
  | "server"
  | "http";

export interface TestResult {
  ok: boolean;
  kind: TestKind;
  message: string;
}

const result = (kind: TestKind, message: string): TestResult => ({ ok: kind === "ok", kind, message });

export const TEST_SYSTEM = 'Answer with exactly this JSON object and nothing else: {"ok": true}';
export const TEST_CONTENT = "Connection test.";

/** The test's request: tiny, no recipe, no personal data. */
export const testRequest = (s: AiSettings, key: string | null) => aiRequest(s, key, TEST_CONTENT, TEST_SYSTEM, 64);

/** What is missing before a request makes sense; null: go ahead. */
export function testPrecheck(s: AiSettings, hasKey: boolean, needsKey: boolean): TestResult | null {
  if (!s.model.trim()) return result("needModel", tr("aiTestNeedModel"));
  if (needsKey && !hasKey) return result("needKey", tr("aiTestNeedKey"));
  return null;
}

/** The request did not arrive at all (no connection, refused, certificate, unknown host). */
export const testUnreachable = (error: string): TestResult =>
  result("unreachable", tr("aiTestUnreachable", { error: error.replace(/\s+/g, " ").slice(0, 80) }));

const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" ? (x as Record<string, unknown>) : {});

/** The provider's own error text (OpenAI style `error.message`, Anthropic the same, Mistral/others `message`). */
function detailOf(json: unknown): string {
  const o = obj(json);
  const e = obj(o.error);
  const raw = typeof e.message === "string" ? e.message : typeof o.message === "string" ? o.message : "";
  // A list of errors (Gemini compatibility layer answers `[{ "error": … }]`).
  const first = Array.isArray(json) ? detailOf(json[0]) : "";
  return (raw || first).replace(/\s+/g, " ").slice(0, 160);
}

const MODEL_WORDS =
  /(model.*(not found|not exist|does not exist|unknown|invalid|not supported|unavailable|decommissioned|not a valid|no longer))|((unknown|invalid|no such|unsupported|not a valid) model)|^model:/i;

/** Reads the answer of the test request. `status`/`json` as `requestUrl` gives them (json null: no JSON body). */
export function testOutcome(provider: AiSettings["provider"], status: number, json: unknown): TestResult {
  if (status >= 200 && status < 300) {
    if (!json || typeof json !== "object") return result("address", tr("aiTestAddress"));
    const text = answerText(provider, json);
    if (!text.trim()) return result("empty", tr("aiEmpty"));
    const a = text.indexOf("{");
    const b = text.lastIndexOf("}");
    try {
      if (a < 0 || b <= a || typeof JSON.parse(text.slice(a, b + 1)) !== "object") throw new Error("no object");
    } catch {
      return result("noJson", tr("aiTestNoJson"));
    }
    return result("ok", tr("aiTestOk"));
  }
  const detail = detailOf(json);
  const withDetail = (base: string) => (detail ? `${base} (${detail})` : base);
  if (status === 401 || status === 403) return result("key", tr("aiKey"));
  if (status === 400 && /api[ _-]?key|x-api-key|authentication/i.test(detail)) return result("key", tr("aiKey"));
  if (status === 429 || /credit balance|quota|billing|insufficient/i.test(detail))
    return result("limit", withDetail(tr("aiLimit")));
  if ([400, 404, 422].includes(status) && MODEL_WORDS.test(detail))
    return result("model", withDetail(tr("aiTestModel")));
  if (status === 404) return result("address", tr("aiTestAddress404"));
  if (status >= 500) return result("server", tr("serviceDown"));
  return result("http", withDetail(tr("httpError", { status })));
}
