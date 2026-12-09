# Design guide

The shared rules for every page of the plugin, so that a new page looks and behaves like the older ones (overview, recipe, cooking mode, shopping list, meal plan). It is a checklist: read it before you build or change a screen, and tick it off in the pull request. [AGENTS.md](../AGENTS.md) and the pull request template point here for every UI change.

Where a rule names a class or token, it exists in `src/plugin.css` today. Where it says "target", the class or behavior is planned and the issue named next to it tracks it; until then, follow the rule with what exists and do not invent a new variant.

## Principles

1. **Purpose.** Every screen does one job for one reader. If a part does not serve it, it does not belong there.
2. **Agency and forgiveness.** The user decides and can take it back. Nothing is thrown away or sent without a clear step; destructive actions ask or offer undo.
3. **Familiarity and consistency.** The same thing looks and works the same everywhere: the same frame, the same title place, the same button for the same job.
4. **Simplicity, common path first.** Show the usual action first and big. Rare or advanced options sit one level deeper. Show, do not explain.
5. **Craft.** Spacing, type and colour are decisions from a small set, not one-off values. Colour carries meaning.
6. **Feedback.** Say what happened in the form that fits: status (a state that stays), progress (it takes a while), completion (it worked), warning (before it hurts), error (it did not work, and what to do).
7. **Wayfinding.** On every screen the user can tell where they are, what else is there and how to get out.
8. **Grouping.** Things that belong together sit together; space and headings separate the rest. Proximity means relation.
9. **Direct labels.** A label says what the control does. If a control needs an explanation line, the label is wrong.
10. **Responsibility at the moment of the action.** Privacy and cost notes appear next to the action that causes them, once, not as a permanent block on every visit.
11. **Accessibility.** Text stays readable, targets stay reachable, nothing relies on colour alone, and the page respects reduced motion, reduced transparency and more contrast.

## Page frame and title

- Every page besides the overview is a `rz-uebersicht` plus the shared narrow-page class. Target (#508): `rz-seite-schmal`, a column of at most 760 px with the title row left-aligned and the title taking the free width (30 px, 34 px from 860 px). Today the same rules sit in `plugin.css` as `:is(.rz-einkauf, .rz-da)` ("Shopping list page") and apply only to those two pages; do not copy them again, use the shared class once it exists.
- The title row is `PageTitle` (`src/ui/pageTitle.tsx`): back, title, and for a page kept in a note the small button that opens the note. No page builds its own title row, and no page puts the title right-aligned or centred.
- The page is a column with `gap` (see spacing), not a stack of paragraphs with margins.
- Line length stays readable: no text line wider than the 760 px column.

## One primary action per screen

- `rz-knopf-haupt` appears once per visible screen (shopping list: the add button; cards: "Add a card"). Everything else is `rz-knopf` or `rz-knopf-klein`.
- Actions that repeat per row are icon buttons (`rz-symbol`) or one "…" menu per row, not two or three text buttons per row.
- A save bar at the bottom of a long form keeps the primary action in reach (same material as the cooking footer `rz-koch-fuss`: `--k-glas` with blur). Target for the receipt review.

## Hint boxes

- `rz-hinweis` is for a state: an error, a warning before a loss, a success. At most one per screen, at the top; `rz-hinweis-ok` and `rz-hinweis-warn` carry the meaning.
- Explanations and privacy notes are one sentence in `rz-leise` (13 px) directly below the control that triggers them. Legal text goes into the dialog or a collapsible section (`rz-abschnitt-kopf`), at the moment the user switches the thing on.
- No permanent boxes that show on every visit; if the user has read it once, it is gone.

## Spacing

- Scale: 4, 8, 12, 16, 24 px. Nothing between.
- Children of a page: `gap` 14 px (as in `.rz-ue-kopf`). Between sections: 24 px. Rows in a list: 8 px.
- Every container with children is `display: flex` (column) or `grid` with `gap`. Never rely on paragraph margins; elements that touch are a bug.

## Type scale

Four steps instead of one size per component:

| Step    | Use                                    | Class or value                                    |
| ------- | -------------------------------------- | ------------------------------------------------- |
| Title   | Page title                             | `rz-ue-titel`: serif 34 px, 30 px narrow, bold    |
| Section | Heading of a section on a page         | `rz-h2`: serif 22 px, bold                        |
| Group   | Label of a group in a list             | `rz-raster-titel`: 12.5 px, capitals, `--k-leise` |
| Text    | Body 15 to 16 px, secondary text 13 px | `rz-leise` for the quiet colour                   |

- Do not add a new font size or a new heading style for one page. If none of the four fits, change the design, not the scale.
- Amounts and counts use `font-variant-numeric: tabular-nums` so columns line up.

## Colour and states

- Only `--k-*` tokens, never a value or an Obsidian variable such as `--interactive-accent` in a component. The mapping to Obsidian's theme sits once at the top of `plugin.css`.
- `--k-akzent`: the primary action, the selection and "today". Not a fill for big areas, bars or info boxes.
- `--k-akzent-zart` is a tint for selection, not for hint boxes.
- Surfaces: `--k-grund` (page), `--k-flaeche` (cards), `--k-tief` (quiet bands), borders `--k-linie`. Text: `--k-tinte`, `--k-leise`.
- States: `--k-kraut` and `--k-kraut-zart` (good), `--k-warn` and `--k-warn-zart` (attention), `--k-gefahr` (error, delete). A state is never colour only: it comes with a word or an icon.
- Check both themes; the dark theme is Obsidian's own palette, so contrast differs.

## Form controls in real Obsidian

Obsidian styles `input` and `select` itself, and the preview does not show that. Only `pnpm e2e` does.

- Checkbox: `accent-color` is ignored in Obsidian and the box turns purple. Set Obsidian's variables on the checkbox: `--checkbox-color: var(--k-akzent)` and `--checkbox-color-hover: var(--k-akzent-hover)`. Target (#509): one rule for `.rz-root input[type="checkbox"]`.
- Select: do not use the `background` shorthand, it removes Obsidian's arrow image. Set `background-color` only, so a select keeps its arrow and is not mistaken for a text field.
- Fields are 40 px high with the radius of `.rz-feld input`; a select looks like a select.
- Pick a segmented control or a clear label instead of three-way dropdowns that need an explanation line.

## Empty states

- Always `rz-leer` with `rz-leer-icon`, `rz-leer-titel`, one sentence and one primary button (the shopping list `EmptyState` in `src/ui/shoppingParts.tsx` is the model).
- An empty state says what the page is for and offers the first step. A grey sentence with a button is not an empty state.
- Legal or privacy text belongs here only if it applies to that first step.

## Header, back and navigation

- Back leads to a named place. On wide screens show the target as text ("Shopping list"), as the recipe page does in `rz-detail-leiste`; on narrow screens the arrow is enough. `PageTitle` shows back on narrow layouts only unless `backAlways` is set (a page inside a page).
- A page the user is meant to use has an entry in the navigation (`PageNav` in `src/ui/sidebar.tsx`) or a chip on its parent page (`rz-ek-links`, `rz-knopf-klein` with icon). Not a loose button inside the content.
- A step in a flow (import, review) goes back one step, not out of the page, and asks first if work would be lost.
- Related pages link to each other; no dead ends.

## Wording

- Address the user as "you" (German: "du"). Short sentences, no "the plugin" (use "Better Cooking" if the name is needed), no jargon: vault (say "Obsidian" or "your notes"), TSE, repository, token.
- Buttons are verb plus object: "Add receipt", "Save", "Choose file". No "OK", no "Yes" for a question.
- Amounts as "9.35 €" in English and "9,35 €" in German, dates as "4 Dec" ("4. Dez.") as in the meal plan. Format with the existing helpers, not by hand.
- Subtitles show what the user recognises (last four digits of a card), not technical types.
- All texts go through `tr()` in both languages.

## Motion

- Buttons get press feedback from `rz-knopf:active` (scale 0.975); new buttons inherit it, do not add another.
- Opening a row or section animates height and opacity with `--k-kurve`.
- Everything animated has a fallback in the `prefers-reduced-motion` block of `plugin.css`: no movement, opacity only. Transparency has a fallback in `prefers-reduced-transparency`, more contrast in `prefers-contrast`; extend those blocks when you add a glass surface or a border that carries meaning.

## Review checklist for a UI pull request

- [ ] One purpose, one primary button, no second explanation of the same thing.
- [ ] `PageTitle`, shared page frame, title in the same place as on the other pages.
- [ ] Only `--k-*` colours, spacing from the scale, one of the four type steps, no new font size.
- [ ] At most one hint box, at the top; privacy text next to the action.
- [ ] Empty state, loading and error state exist and follow the patterns above.
- [ ] Back goes somewhere named; the page can be reached from navigation or a parent page.
- [ ] Texts in both languages, "you", verb plus object, no jargon.
- [ ] `pnpm preview`: `dev/preview.html` at 1400 px and 390 px, light and dark.
- [ ] `pnpm e2e`: look at the screenshots in `dev/e2e/.run/shots`. Checkboxes, selects and Obsidian's own styles show only there.
- [ ] Keyboard: every action can be reached and has a visible focus; targets are large enough on a phone.
- [ ] Reduced motion, reduced transparency and more contrast checked if you added motion, glass or a border.
- [ ] Screenshots attached to the pull request; this guide updated if you changed a rule.
