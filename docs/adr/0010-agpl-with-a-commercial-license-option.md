# 0010: AGPL-3.0 with a commercial license option

- Status: Accepted
- Date: 2026-11-29
- Decided by: Jakob Bolenbach

## Context

[ADR 0001](0001-license.md) chose the PolyForm Noncommercial License 1.0.0 so that the plugin is free for everyone while the right to sell it stays with the author. Since then:

- The goal of ADR 0001 (Jakob Bolenbach keeps the right to license commercially) can be reached with a strong copyleft license plus a commercial license (dual licensing). What changes: only Jakob Bolenbach can grant commercial licenses without copyleft, and closed use needs his license; but anyone may sell open AGPL copies.
- The Obsidian directory scanner warns that PolyForm Noncommercial is not a recognized license, and GitHub does not detect it.
- PolyForm Noncommercial forbids all use in a business, also for people who only want to use the plugin at work.
- Obsidian ecosystem: in a sample of community plugins about 80 % use MIT and about 8 % use GPL or AGPL. A recognized open source license fits the ecosystem and builds trust; a noncommercial license is rare and puts contributors off.
- A web app (#16) would run the code as a network service. The AGPL covers that case; the GPL does not.

## Decision

License the code under the **GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later)**. `LICENSE` holds the verbatim text of the AGPL-3.0 with no additions, so that GitHub detects it. The copyright notice is `Copyright (c) 2026 Jakob Bolenbach` (README). Next to it Jakob Bolenbach grants **commercial licenses** on request (issue with the label `commercial-license`) to everyone who does not want to meet the AGPL terms. It applies from the next release, and on `main` from this change on.

## Consequences

- The project is open source in the sense of the Open Source Definition, and recognized by GitHub and the directory scanner.
- Everyone, businesses included, may use and change it. Whoever passes it on, changed or not, may do so only under the AGPL, with the license text, the copyright notice and the source code for the recipients. Whoever offers a changed version to users over a network must offer those users its source code (section 13). Closed use needs a commercial license from Jakob Bolenbach.
- So that Jakob Bolenbach may license every contribution also commercially, external code contributions need the contributor license agreement from CONTRIBUTING.md: the contribution is under the AGPL, and he may also license it under other terms. So far the repository contains no contributions by third parties (all commits are by Jakob Bolenbach; `Co-authored-by` lines name AI assistance, not rights holders). The CLA is not set up yet, so outside pull requests are still not merged.
- Versions up to 1.0.0 remain under PolyForm Noncommercial 1.0.0; copies already received keep those terms. The new license applies from the next release, and on `main` from this change on.
- Accepted disadvantage: others may sell copies of the open AGPL code (as long as they meet the AGPL terms). Jakob Bolenbach accepts this.
- Third-party components keep their own licenses (THIRD_PARTY_NOTICES.md); MIT and ISC are compatible with the AGPL, and the fonts may be bundled; they stay under the SIL OFL. _(amended 06.12.2026 by ADR 0017: Apache-2.0 is also accepted, for jsQR only, see [ADR 0017](0017-a-qr-decoder-under-apache-2.md))_
- This is not legal advice; before selling commercial licenses, the terms should be checked by a lawyer.
