// A small robots.txt reader for the probes that ask a retailer's host once before the plugin ever sends a request there (ADR 0018 open point 2, "Honest record of a
// mistake"): `robotsAllows(text, path)` follows RFC 9309 for the group of `*` (and of a named agent), with the `*` wildcard, the `$` end anchor, the longest matching rule
// winning and Allow winning a tie, and it matches against the path with its query, as crawlers do. The plugin itself never reads robots.txt at run time (that would be one more
// request to the host); this is the check a person or a probe runs on the paths the plugin would use. Pure. Tested in tests/robots.test.ts.

interface Rule {
  allow: boolean;
  pattern: string;
}

/** The rules that apply to `agent`: the groups naming it, else the groups of `*`; a group may be split over the file and its parts are joined. */
function rulesFor(text: string, agent: string): Rule[] {
  const named: Rule[] = [];
  const any: Rule[] = [];
  let agents: string[] = [];
  let inRules = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === "user-agent") {
      if (inRules) agents = [];
      inRules = false;
      agents.push(value.toLowerCase());
    } else if (field === "allow" || field === "disallow") {
      inRules = true;
      if (!value) continue;
      const rule = { allow: field === "allow", pattern: value };
      if (agents.includes("*")) any.push(rule);
      if (agents.some((a) => a !== "*" && agent.toLowerCase().includes(a))) named.push(rule);
    }
  }
  return named.length ? named : any;
}

/** Does the rule's pattern (with `*` and a closing `$`) match the start of `path`? */
function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = body
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${re}${anchored ? "$" : ""}`).test(path);
}

/** May `agent` (default: any) request `path` (with its query, starting with "/")? No rule that matches means yes; the longest pattern wins, Allow on a tie. */
export function robotsAllows(text: string, path: string, agent = "*"): boolean {
  let best: Rule | undefined;
  for (const rule of rulesFor(text, agent)) {
    if (!matches(rule.pattern, path)) continue;
    if (
      !best ||
      rule.pattern.length > best.pattern.length ||
      (rule.pattern.length === best.pattern.length && rule.allow)
    )
      best = rule;
  }
  return best?.allow ?? true;
}

/** The paths of the list that the file disallows (empty: all may be asked). */
export const robotsBlocked = (text: string, paths: readonly string[], agent = "*"): string[] =>
  paths.filter((p) => !robotsAllows(text, p, agent));
