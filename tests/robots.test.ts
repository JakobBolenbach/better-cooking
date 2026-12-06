// The robots.txt reader of the probes (dev/robots.ts), on an invented file that has the shapes of a real one: groups split over the file, wildcards in the middle and at
// the start, an end anchor, Allow against a longer Disallow, comments, and a named agent.
import { describe, expect, it } from "vitest";
import { robotsAllows, robotsBlocked } from "../dev/robots";
import { marketsPath, searchPath } from "../src/chains/reweData";

const FILE = `# an invented file
User-agent: *
Disallow: /intern/
Disallow: /*;session
Allow: /*?q=aktion
Disallow: /*?q=
Disallow: /*&q=

User-agent: Beispielbot
Disallow: /

User-agent: *
# the same group again further down
Disallow: /suche/*/treffer$
Disallow:
`;

describe("robotsAllows", () => {
  it("blocks a path by prefix and by a wildcard, and lets the others through", () => {
    expect(robotsAllows(FILE, "/intern/liste")).toBe(false);
    expect(robotsAllows(FILE, "/seite;session=1")).toBe(false);
    expect(robotsAllows(FILE, "/laden")).toBe(true);
  });
  it("blocks a query parameter anywhere, as `/*?q=` and `/*&q=` say", () => {
    expect(robotsAllows(FILE, "/api/x?q=milch")).toBe(false);
    expect(robotsAllows(FILE, "/api/x?a=1&q=milch")).toBe(false);
    expect(robotsAllows(FILE, "/api/x?query=milch")).toBe(true);
  });
  it("lets the longer Allow win over a Disallow, and Allow win a tie", () => {
    expect(robotsAllows(FILE, "/api/x?q=aktion")).toBe(true);
    expect(robotsAllows("User-agent: *\nDisallow: /a\nAllow: /a", "/a")).toBe(true);
  });
  it("joins a group that is split over the file, and honors the end anchor", () => {
    expect(robotsAllows(FILE, "/suche/x/treffer")).toBe(false);
    expect(robotsAllows(FILE, "/suche/x/treffer/2")).toBe(true);
  });
  it("applies the group of a named agent instead of `*`, and an empty Disallow blocks nothing", () => {
    expect(robotsAllows(FILE, "/laden", "Beispielbot/1.0")).toBe(false);
    expect(robotsAllows("User-agent: *\nDisallow:", "/alles")).toBe(true);
    expect(robotsAllows("", "/alles")).toBe(true);
  });
});

describe("the paths of the REWE chain against a file that forbids them", () => {
  const paths = [marketsPath("50667"), searchPath("4300101", "Butter")];
  it("are allowed by a file that forbids other things", () => {
    expect(robotsBlocked(FILE, paths)).toEqual([]);
  });
  it("are blocked when the file forbids the search or the market selection, also by wildcard", () => {
    expect(robotsBlocked("User-agent: *\nDisallow: /api/stationary-product-search/", paths)).toEqual([paths[1]]);
    expect(robotsBlocked("User-agent: *\nDisallow: /*?query=\nDisallow: /*&wwIdent=", paths)).toEqual([paths[1]]);
    expect(robotsBlocked("User-agent: *\nDisallow: /shop/api/marketselection/", paths)).toEqual([paths[0]]);
    expect(robotsBlocked("User-agent: *\nDisallow: /", paths)).toEqual(paths);
  });
});
