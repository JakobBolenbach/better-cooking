# Design guide

The shared rules for every page of the plugin, so that a new page looks and behaves like the older ones (overview, recipe, cooking mode, shopping list, meal plan). It is a checklist: read it before you build or change a screen, and tick it off in the pull request. [AGENTS.md](../AGENTS.md) and the pull request template point here for every UI change.

Where a rule names a class or token, it exists in `src/plugin.css` or `src/ui/` today. Where it says "target", the class or behavior does not exist yet and the issue named next to it tracks it; until then, follow the rule with what exists and do not invent a new variant. Where the code still breaks a rule, the guide says so.

## Principles

1. **One job.** Every screen does one job for one reader. A part that does not serve it does not belong there.
2. **Undo and consent.** The user decides and can take it back. Nothing is thrown away or sent without a clear step; destructive actions ask or offer undo.
3. **Same thing, same place.** The same frame, the same title place, the same button for the same job.
4. **Common path first.** The usual action is first and big. Rare or advanced options sit one level deeper. Show, do not explain.
5. **Few values.** Spacing, type and colour come from a small set, not one-off values. Colour carries meaning.
6. **The right kind of feedback.** Status (a state that stays), progress (it takes a while), completion (it worked), warning (before it hurts), error (it did not work, and what to do).
7. **Know where you are.** The user can tell where they are, what else is there and how to get out.
8. **Near means related.** Things that belong together sit together; space and headings separate the rest.
9. **Labels say the action.** If a control needs an explanation line, its label is wrong.
10. **Say it when it matters.** Privacy and cost notes appear next to the action that causes them, once, not as a block on every visit.
11. **Everyone can use it.** Text stays readable, targets reachable, nothing relies on colour alone, and the page respects reduced motion, reduced transparency and more contrast.

## Page frame and title

- This applies to sub-pages (everything the sidebar or the overview leads to). The recipe page (`rz-detail-leiste`) and cooking mode have their own frames and are exceptions; the overview is the root.
- A sub-page is a `rz-uebersicht rz-seite-schmal`: one column of at most 760 px (`.rz-uebersicht.rz-seite-schmal` in `plugin.css`, section "Page frame of every sub-page"). Every sub-page has the class on its root, including the settings pages and the first-start guide; a page does not set its own `max-width`.
- The title row is `PageTitle` (`src/ui/pageTitle.tsx`): back, title, and for a page kept in a note the button that opens the note. It builds the row as `rz-ue-titelzeile rz-seite-titelzeile` (left-aligned, the title takes the free width, 30 px, 34 px from 860 px container width), so no page can deviate. No page builds its own title row or puts the title right-aligned or centred. Exceptions: the overview, the recipe page's own bar, and the first-start guide (`setupPage.tsx`), which has its own title row with the skip button instead of Back.
- The page is a column with `gap`, not a stack of paragraphs with margins.
- No text line wider than the page column.

## One primary action per screen

- `rz-knopf-haupt` is the loudest button and there is one per screen content. The sidebar's "Fetch recipe" is the app's own primary button and does not count for a sub-page; the overview shows two today (sidebar and empty state), so do not take it as the model.
- The shopping list's add button is `rz-rund` (a round icon button), its one primary action. Cards: "Add a card". Everything else is `rz-knopf` or `rz-knopf-klein`.
- Actions that repeat per row are icon buttons (`rz-symbol`) or one "…" menu per row, not two or three text buttons.
- A long form keeps its primary action in reach with a sticky save bar in the material of the cooking footer (`rz-koch-fuss`: `--k-glas` with blur, the plain `--k-grund` with reduced transparency, padding for `--rz-unten`). Model: the receipt review (`rz-bon-fuss`, `src/ui/receiptFooter.tsx`): the secondary action (Discard) on the left, the primary one on the right, the sentence about the save directly above them. The review asks before Discard, Back and Esc throw corrections away, and leaves at once without changes; the question replaces the buttons in the bar (as in the recipe editor: Keep left, Discard right as danger). The limit: a click in the sidebar or a command leaves the page without asking, like the recipe editor does; a form that is meant to guard against that needs a hook into the page change (`blocksPageChange`), which the review does not have yet.

## Hint boxes

- `rz-hinweis` is for a state: an error, a warning before a loss, a success. At most one per screen, at the top; `rz-hinweis-ok` and `rz-hinweis-warn` carry the meaning.
- An explanation or privacy note is one sentence in `rz-leise` directly below the control that triggers it. `rz-leise` sets only the colour; the 13 px comes from the context class, so set it there (a size class is a target, not an existing one). Legal text goes into the dialog or a collapsible section (`rz-abschnitt-kopf`) at the moment the user switches the thing on.
- No permanent boxes on every visit, unless an ADR requires it. [ADR 0012](adr/0012-shopping-stores-prices-offers-cards.md) does: the fetch date and "prices may vary by store" stay visible, and unsupported chains stay shown. Do not add more.

## Spacing

The scale the code uses: 4, 8, 12, 14, 16, 20, 24, 28 px. Use these; add no value between them.

- Children of a page and of a title block: 14 px `gap` (`.rz-ue-kopf`, with 18 px below it). Between sections: 24 or 28 px (28 where section follows section). Rows in a list: 8 px; rows that carry a bar (the amounts of the purchase history) 12 px, so the bars of two rows do not touch. Inside a card: 12 or 16 px.
- Every container with children is `display: flex` or `grid` with `gap`. Elements that touch are a bug.
- Narrowing 14/18/20 to fewer steps is a possible later clean-up (target); do not do it inside a feature change.

## Type scale

Four steps instead of one size per component:

| Step    | Use                               | Class or value                                     |
| ------- | --------------------------------- | -------------------------------------------------- |
| Title   | Page title                        | `rz-ue-titel`: serif 34 px, bold                   |
| Section | Heading of a section              | `rz-h2`: serif 22 px, bold                         |
| Group   | Label of a group in a list        | `rz-raster-titel`: 12.5 px, capitals, quiet colour |
| Text    | Body 15 to 16 px, side text 13 px | quiet colour with `rz-leise`                       |

- The title is 30 px on a narrow screen and 34 px from 860 px container width on every sub-page (`rz-seite-titelzeile`, see "Page frame and title").
- No new font size and no new heading style for one page. If none of the four fits, change the design, not the scale.
- Amounts and counts use `font-variant-numeric: tabular-nums`.
- Back and forward around a value (a week, a year) is `Stepper` (`src/ui/stepper.tsx`, `rz-vorzurueck`): 44 px arrows, at the end of the range `aria-disabled` and not `disabled`, so the focus is not lost.

## Colour and states

- Components use `--k-*` tokens only, never a fixed value or an Obsidian variable such as `--interactive-accent`. The mapping to Obsidian's theme sits at the top of `plugin.css`.
- There are three palettes (kitchen, Obsidian, calm), each light and dark. A colour that works in one can fail in another; the review checks all of them.
- `--k-akzent`: the primary action, the selection and "today". Not a fill for big areas, bars or info boxes. The one exception is the bar of the running month in the purchase history: that is "today" in a chart, and every other bar is quiet (`--k-tinte-weich` mixed into `--k-tief`). `--k-akzent-zart` is a tint for selection, not for hint boxes.
- Surfaces: `--k-grund` (page), `--k-flaeche` (cards), `--k-tief` (quiet bands), borders `--k-linie`. Text: `--k-tinte`, `--k-leise`.
- States: `--k-kraut` and `--k-kraut-zart` (good), `--k-warn` and `--k-warn-zart` (attention), `--k-gefahr` (error, delete). A state is never colour only: it comes with a word or an icon.

## Form controls in real Obsidian

Obsidian styles `input` and `select` itself. The preview does not show that; only `pnpm e2e` does.

- Checkbox: `accent-color` is ignored in Obsidian and the box turns purple. Set Obsidian's variables on it: `--checkbox-color: var(--k-akzent)` and `--checkbox-color-hover: var(--k-akzent-hover)`. The plugin sets them once on `.rz-root` (#509).
- Select: do not use the `background` shorthand, it removes Obsidian's arrow image. Set `background-color` only, so a select keeps its arrow and is not mistaken for a text field. The options of the open list get `--k-flaeche` and `--k-tinte` too (rule `.rz-root select option`), because Obsidian colors `.dropdown option` by its own theme (#560).
- Fields and touch targets are 44 px high (`min-height: 44px`), with the radius of `.rz-feld input`.
- Use a segmented choice or a clear label instead of a three-way dropdown that needs an explanation line.

## Badges on cards

- All badges of a recipe card sit in one row that wraps (`rz-karte-marken`): the status left, the import or "Being improved" badge right. Do not place a badge on its own. "Tried and tested" is a green check without visible text (the word stays for screen readers and as tooltip); every other badge has its words.

## Disclosures

- A control that opens more text says what it does and follows its state: "More" closed, "Less" open ("Weitere Einstellungen" and "Weitere Einstellungen ausblenden", "Show the new version" and "Hide the new version"); the accessible name follows too ("Show more about X" and "Show less about X"). A label that is a noun and stays true when open ("Choose parts", "Before and after: Ingredients") may keep its words.
- A chevron before the label turns while it is open. Every `<details>` in `src/ui` except that menu is a `Disclosure` (`src/ui/disclosure.tsx`): it takes the state from the `toggle` event, so the label and the chevron stay true for a click, the keyboard and find-in-page. Do not write a bare `<details>` with a fixed text `<summary>`.
- A fold button (a row, a section head, the list of done items) is a `<button>` with `aria-expanded` and a chevron that turns (`rz-icon.auf`); its words may stay the same, the state is in `aria-expanded` and the chevron. The "…" menu (`MoreMenu`, `src/ui/fetchBarParts.tsx`) is the one exempt `<details>`: an icon button with its own name and no label to switch, so it stays a bare `<details>`.

## Empty states

- `rz-leer` with `rz-leer-icon`, `rz-leer-titel`, one sentence and one primary button. The model is `EmptyState` in `src/ui/overview.tsx` (icon, title, text, "Fetch recipe" button). The one in `shoppingParts.tsx` has no button and is not the model. On a page whose primary button sits under the intro all the time (the purchase history: "Add a receipt"), the empty state has no button of its own: one page has one primary, and it does not move when the page empties.
- An empty state says what the page is for and offers the first step. A grey sentence with a button is not an empty state.
- Legal or privacy text belongs here only if it applies to that first step.

## Loading and progress

- A wait shows a progress line (`role="status"`, as in `fetchPricesBar.tsx`), and a result is announced in a live region (`rz-sr` with `aria-live`, as on the shopping list). Never leave a blank page; never block the whole page for one part.

## Header, back and navigation

- Back leads to a named place. Every page opened from another page gives `PageTitle` a `backLabel`: the name of the page Back leads to (`pageLabelKey` in `src/ui/pages.ts`; which page that is comes from `backTarget` and `enterPage`, which record where each of Stores & prices, Shopping plan, Cards, Receipts and Purchase history was opened from, by a button, the sidebar, a command or the settings tab, and take the price comparison being off into account; settings category and video help name "Settings" and the category). The button is the arrow (`rz-symbol`, 44 px) beside the title on a phone; from 560 px container width (`@container rz`, not the recipe bar's 430 px media query) it sits on a row of its own above the title as arrow plus name (`rz-zurueck-seite`, accent colour), so every title starts at the content column. The accessible name is "Back to {name}" (`backTo`). Loyalty cards, a sidebar page, is labelled too. Only the pages the sidebar leads back from (shopping list, meal plan, "What can I cook?", settings list) have no label: Back is the plain arrow, on narrow layouts only.
- A page the user is meant to use has an entry in the navigation (`PageNav` in `src/ui/sidebar.tsx`) or a chip on its parent page (`rz-ek-links`, `rz-knopf-klein` with icon), not a loose button in the content.
- A step in a flow (import, review) goes back one step, not out of the page, and asks first if work would be lost.
- Related pages link to each other; no dead ends.

## Wording

- Address the user as "you" (German "du"). Short sentences, no "the plugin" (use "Better Cooking" when the name is needed), no jargon such as TSE, repository or token. New texts do not say "vault" (say "Obsidian" or "your notes"); Obsidian's own term may stay where it names Obsidian's feature.
- Buttons are verb plus object: "Add receipt", "Save", "Choose file". No "OK", no "Yes" for a question.
- Money: `formatEuro(n, locale)` (`src/storesView.ts`) writes what the locale writes: "1,19 €" in German, "€1.19" in English (en-GB). Receipt cells use `formatCents(cents, separator)` (`src/receipts/amounts.ts`): "3,16" or "3.16" without a currency sign, with a minus for a negative amount. Use the helper of the area you are in; do not write amounts by hand.
- Dates: `shortDate(iso)` (`src/mealPlan.ts`) for headings of the week view ("30 Nov", "30. Nov."); `formatDate(iso)` (`src/i18n.ts`) for a full date ("24.11.2026", "24 Nov 2026").
- Subtitles show what the user recognises (last four digits of a card), not technical types.
- All texts go through `tr()` in both languages.

## Motion

- Buttons get press feedback from `rz-knopf:active` (scale 0.975); new buttons inherit it. Icon buttons (`rz-symbol:active`, 0.95) are the one exception.
- Opening and closing a row or section animates height and opacity with `--k-kurve` (about 0.24 s). Model: the fold of the receipt review (`rz-bon-auf`, `useFold` and `FoldBody` in `src/ui/receiptFold.tsx`): a grid row from `0fr` to `1fr`, so no height is measured; closed, the body is `visibility: hidden` (out of sight, Tab and screen readers) but stays in the page. Under `prefers-reduced-motion` only the opacity fades.
- Rows that open their fields (the receipt review: a reading row per line, the head as one line with an edit button) are one button with `aria-expanded` and `aria-controls`; opening moves the focus into the first field, closing back to the row; a row with a problem starts open and is marked with an icon and a hidden word.
- Everything animated has a fallback in the `prefers-reduced-motion` block of `plugin.css` (no movement, opacity only). Glass has one in `prefers-reduced-transparency`, borders that carry meaning in `prefers-contrast`; extend those blocks when you add one.

## Review checklist for a UI pull request

- [ ] One job, one primary action, no second explanation of the same thing.
- [ ] `PageTitle` and the shared page frame; the title sits where it does on the other sub-pages.
- [ ] Only `--k-*` colours, spacing from the scale, one of the four type steps.
- [ ] At most one hint box, at the top; privacy text next to the action (ADR 0012 texts stay).
- [ ] Empty, loading and error state exist and follow the patterns above.
- [ ] Back goes somewhere named; the page is reachable from the navigation or a parent page.
- [ ] Texts in both languages, "you", verb plus object, amounts and dates through the helpers.
- [ ] `pnpm preview`: `dev/preview.html` at 1400 px and 390 px, light and dark, in all three palettes if you touched colour.
- [ ] `pnpm e2e`: look at the screenshots in `dev/e2e/.run/shots`. Checkboxes, selects and Obsidian's own styles show only there.
- [ ] Keyboard: every action reachable, visible focus, targets at least 44 px on a phone.
- [ ] Reduced motion, reduced transparency and more contrast checked if you added motion, glass or a meaningful border.
- [ ] Screenshots attached to the pull request; this guide updated if you changed a rule.
