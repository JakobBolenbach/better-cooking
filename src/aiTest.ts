// Connection test for the own AI (#197), pure: the small request and the reading of the answer. The request itself
// goes through the same code as an import (sendAi in src/aiImport.ts), and only when the user clicks the button.
import {
  aiErrorMessage,
  aiRequest,
  answerText,
  findJsonObject,
  looksLikeAi,
  type AiProvider,
  type AiSettings,
} from "./ai";
import type { KeyUse } from "./aiKeyBinding";
import { tr } from "./i18n";

export type TestKind =
  | "ok"
  | "needModel"
  | "needKey"
  | "foreignKey"
  | "unconfirmedKey"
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
export const testRequest = (s: AiSettings, key: string | null, withTemperature = true) =>
  aiRequest(s, key, TEST_CONTENT, TEST_SYSTEM, 64, withTemperature);

/** What is missing before a request makes sense; null: go ahead. `provider`: name of the chosen provider, for the message. */
export function testPrecheck(s: AiSettings, use: KeyUse, needsKey: boolean, provider: string): TestResult | null {
  if (!s.model.trim()) return result("needModel", tr("aiTestNeedModel"));
  if (needsKey && use.state === "foreign")
    return result("foreignKey", tr("aiKeyForeign", { host: use.host, name: provider }));
  if (needsKey && use.state === "unconfirmed")
    return result("unconfirmedKey", tr("aiTestUnconfirmed", { host: use.host }));
  if (needsKey && use.state === "none") return result("needKey", tr("aiTestNeedKey"));
  return null;
}

/** The request did not arrive at all (no connection, refused, certificate, unknown host). */
export const testUnreachable = (error: string): TestResult =>
  result("unreachable", tr("aiTestUnreachable", { error: error.replace(/\s+/g, " ").slice(0, 80) }));

/** Reads the answer of the test request. `status`/`json` as `requestUrl` gives them (json null: no JSON body). */
export function testOutcome(provider: AiProvider, status: number, json: unknown): TestResult {
  if (status < 200 || status >= 300) {
    const e = aiErrorMessage(status, json);
    return result(e.kind, e.message);
  }
  if (!looksLikeAi(provider, json)) return result("address", tr("aiTestAddress"));
  const text = answerText(provider, json);
  if (!text.trim()) return result("empty", tr("aiEmpty"));
  return findJsonObject(text) ? result("ok", tr("aiTestOk")) : result("noJson", tr("aiTestNoJson"));
}
