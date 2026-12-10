// Which processor a new recipe would get and why not (#5, #133): read from the settings, the tokens in the secret storage and
// the own AI. Moved out of src/main.ts to keep it within the size budget; the rules are in src/processor.ts and src/socialFlow.ts.
import {
  CLAUDE_TOKEN_ID,
  GITHUB_TOKEN_ID,
  chooseProcessor,
  processorStatus,
  repoValid,
  routineValid,
  type Ready,
} from "./processor";
import type { Settings } from "./settings";
import { socialRoute } from "./socialFlow";
import type { Kind } from "./source";

/** What it needs of the plugin. */
export interface ProcessorHost {
  readonly settings: Settings;
  secret(id: string): string | null;
  aiService: { aiAvailable(): boolean };
}

/** Which processors are set up (token or key and address present), whatever is chosen. */
export function processorsReady(p: ProcessorHost): Ready {
  const e = p.settings;
  return {
    claude: !!p.secret(CLAUDE_TOKEN_ID) && routineValid(e.routine),
    github: !!p.secret(GITHUB_TOKEN_ID) && repoValid(e.repo),
    ai: p.aiService.aiAvailable(),
  };
}

/** Which processor a new recipe would get (null: none) and why not, computed once from the setup. */
export function processorInfoOf(p: ProcessorHost) {
  const ready = processorsReady(p);
  const chosen = p.settings.processor;
  return {
    active: chooseProcessor(chosen, ready.claude, ready.github, ready.ai),
    ready,
    status: processorStatus(chosen, ready),
    /** The way for a social media link (src/socialFlow.ts). */
    route: (kind: Kind) => socialRoute(kind, chosen, ready, p.settings.instantFirstVersion),
  };
}
