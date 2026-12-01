// Classifies errors seen in Obsidian's console during `pnpm e2e`. Pure, tested in tests/e2eErrors.test.ts.

/** The plugin logs with the prefix "Better Cooking: " (console.error), or fails inside its own bundle. */
export function isPluginError(e) {
  return /Better Cooking:/i.test(e.text) || /plugins\/better-cooking\//.test(`${e.where} ${e.stack ?? ""}`);
}

/** Known noise of a headless Obsidian that is not about the plugin (kept short, add only with a reason). */
const NOISE = [/Failed to load resource: net::ERR_(INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|CONNECTION_REFUSED)/];

/** Everything counts as a failure, except known noise that is not the plugin's. */
export function isIgnoredError(e) {
  return !isPluginError(e) && NOISE.some((r) => r.test(e.text));
}
