# Architecture decision records

One file per decision that has lasting impact (license, tooling, architecture, data format). Numbered, never deleted; a replaced decision gets the status `Superseded by NNNN`.

Template:

```markdown
# NNNN: Title

- Status: Proposed | Accepted | Superseded by NNNN
- Date: YYYY-MM-DD
- Decided by: name

## Context

## Decision

## Consequences
```

| ADR                                                           | Title                                              | Status                                                               |
| ------------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------- |
| [0001](0001-license.md)                                       | PolyForm Noncommercial license                     | Superseded by 0010                                                   |
| [0002](0002-tooling-and-quality-gates.md)                     | Tooling and quality gates                          | Accepted                                                             |
| [0003](0003-own-repository.md)                                | Own repository, port of version 0.1.4              | Accepted                                                             |
| [0004](0004-code-language.md)                                 | Language of code, docs and UI                      | Accepted                                                             |
| [0005](0005-imports-without-an-ai-vendor.md)                  | Imports without an AI vendor                       | Accepted                                                             |
| [0006](0006-hand-edits-and-the-import-fingerprint.md)         | Hand edits and the import fingerprint              | Accepted                                                             |
| [0007](0007-improvements-arrive-as-proposals.md)              | Improvements arrive as proposals                   | Accepted, amended by 0011                                            |
| [0008](0008-record-how-a-recipe-was-read.md)                  | Record how a recipe was read                       | Accepted                                                             |
| [0009](0009-ingredients-per-step.md)                          | Ingredients per step are written explicitly        | Accepted                                                             |
| [0010](0010-agpl-with-a-commercial-license-option.md)         | AGPL-3.0 with a commercial license option          | Accepted, amended by 0017                                            |
| [0011](0011-the-ai-watches-the-video.md)                      | The AI watches the video                           | Accepted                                                             |
| [0012](0012-shopping-stores-prices-offers-cards.md)           | Shopping: stores, prices, offers and loyalty cards | Accepted, amended by 0014, 0016 and 0018, in force only with 0020 on |
| [0013](0013-pictures-for-recipes-from-ai-ideas.md)            | Pictures for recipes saved from AI ideas           | Accepted                                                             |
| [0014](0014-receipts-and-purchase-history.md)                 | Receipts and purchase history                      | Accepted, price book part see 0020, route 2 see also 0021            |
| [0015](0015-folders-for-the-plugins-notes.md)                 | Folders for the plugin's notes                     | Accepted                                                             |
| [0016](0016-prices-without-an-offer.md)                       | Prices without an offer                            | Accepted                                                             |
| [0017](0017-a-qr-decoder-under-apache-2.md)                   | A QR decoder under Apache-2.0                      | Accepted                                                             |
| [0018](0018-rewe-prices-from-stationary-search.md)            | REWE prices from the stationary product search     | Accepted                                                             |
| [0019](0019-own-stores-and-imported-flyers.md)                | Own stores and imported flyers                     | Proposed                                                             |
| [0020](0020-price-comparison-is-experimental.md)              | The price comparison is experimental               | Accepted                                                             |
| [0021](0021-receipt-pictures-read-by-the-claude-processor.md) | Receipt pictures read by the Claude processor      | Proposed                                                             |
