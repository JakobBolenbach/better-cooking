# 0023: Versioning scheme

- Status: Accepted
- Date: 2026-12-12
- Decided by: Jakob Bolenbach (owner decisions of 12.12.2026, issue #576: when the major version rises, patch versions without a beta); the other rules below are the Engineer's proposal of 10.12.2026, taken as written

## Context

Up to 1.3.0 the version number followed the work rather than a rule: 1.2.0 ran as betas and was never published (its work came out as 1.3.0), and the line between a major, a minor and a patch version was never written down. Users of the community directory see the number and the "what is new" lines; testers install betas with BRAT ([beta testing](../beta-testing.md)). The mechanics of a release (tags, `manifest-beta.json`, the Release workflow) are in the developer guide under "Releases"; this ADR decides what a number means and when a beta is needed.

## Decision

Versions follow [semantic versioning](https://semver.org) in the form `x.y.z`, with these meanings for this plugin:

1. **Major version (`2.0.0`) only on a break for users**: something a user has to adapt to, such as a note format that older notes have to be converted for, a feature or setting that goes away, or a command whose name or meaning changes. A large new feature without such a break (for example sync for a household) is a minor version.
2. **Minor version (`1.4.0`) = new features = one milestone.** A minor version is planned as a GitHub milestone with the same name; its scope is the milestone. Every minor version goes through at least one beta before it is published.
3. **Patch version (`1.4.1`) = fixes of the published version only**: no new feature, no new setting, no new or changed network request, no change of a note format. A patch version **may go out without a beta** if the fixes are small and `pnpm check`, `pnpm build` and `pnpm e2e` are green on the release commit; otherwise it goes through a beta first. Small means: the fix is confined to the broken behavior, and a tester would not need a test list to check it.
4. **Beta (`1.4.0-beta.n`)** always belongs to the next planned version (minor or patch), never to a published one; `n` counts up from 1 without gaps.
5. **No number is skipped or used twice.** If a planned version changes its scope, the milestone changes, not the number.
6. **Changelog:** a fault that existed only in a beta and was fixed before the release does not appear in the changelog of the finished version; the changelog describes the change from the previous published version.
7. **Who publishes:** unchanged. A beta (pre-release) may be published without a separate OK; a regular version (minor or patch) only with the owner's explicit OK.

## Exception: 1.4.1

_Owner decision of 16.12.2026, in the test of 1.4.1-beta.1._ The rebuild of the shopping list, the plan page and the store search (#516, #645, #646, #647) and its follow-ups ship as 1.4.1, although they bring new features, a new note field and a changed request (REWE and EDEKA through the store search), which rule 3 keeps out of a patch version. The owner had placed the rebuild as 1.4.1 before this ADR was accepted (15.12.2026), and 1.4.1-beta.1 is already out. The exception is for 1.4.1 only: from 1.4.2 on, rule 3 applies.

## Consequences

- The release steps in the developer guide stay as they are; the guide points here for when to use which number.
- A fix that needs a new setting or request waits for the next minor version, or the owner decides an exception in the release pull request.
- A patch version without a beta reaches all users at once, so the e2e run on the release commit is mandatory for it.
- The major version stays at 1 until the first real break; plans such as sharing a household's recipes do not raise it by themselves.
