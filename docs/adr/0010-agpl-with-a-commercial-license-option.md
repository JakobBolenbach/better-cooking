# 0010: AGPL-3.0 with a commercial license option

- Status: Accepted
- Date: 2026-11-29
- Decided by: Jakob Bolenbach

## Context

[ADR 0001](0001-license.md) chose the PolyForm Noncommercial License 1.0.0 so that the plugin is free for everyone while the right to sell it stays with the author. Since then:

- The goal of ADR 0001 (keep sales and commercial licensing with the author) can also be reached with a strong copyleft license plus a commercial license (dual licensing).
- The Obsidian directory scanner warns that PolyForm Noncommercial is not a recognized license, and GitHub does not detect it.
- PolyForm Noncommercial forbids all use in a business, also for people who only want to use the plugin at work.
- Obsidian ecosystem: in a sample of community plugins about 80 % use MIT and about 8 % use GPL or AGPL. A recognized open source license fits the ecosystem and builds trust; a noncommercial license is rare and puts contributors off.
- A web app (#16) would run the code as a network service. The AGPL covers that case; the GPL does not.

## Decision

License the code under the **GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later)**. `LICENSE` holds the verbatim text of the AGPL-3.0 with no additions, so that GitHub detects it. The copyright notice is `Copyright (c) 2026 Jakob Bolenbach` (README). Next to it the author grants **commercial licenses** on request to everyone who does not want to meet the AGPL terms.

## Consequences

- The project is open source in the sense of the Open Source Definition, and recognized by GitHub and the directory scanner.
- Everyone, businesses included, may use, change and share it. Whoever distributes a changed version or offers it as a network service must publish the source of that version under the AGPL, or buy a commercial license.
- To stay the only rights holder, external code contributions need the contributor license agreement from CONTRIBUTING.md: the contribution is under the AGPL, and the author may also license it commercially. The CLA is not set up yet, so outside pull requests are still not merged.
- Versions up to 1.0.0 remain under PolyForm Noncommercial 1.0.0; copies already received keep those terms. The new license applies from the next version.
- Accepted disadvantage: others may sell copies of the open AGPL code (as long as they publish their source). The author accepts this.
- Third-party components keep their own licenses (THIRD_PARTY_NOTICES.md); MIT, ISC and SIL OFL are compatible with the AGPL.
- This is not legal advice; before selling commercial licenses, the terms should be checked by a lawyer.
