// Helpers for tests that read the "Buy at" rows of the price sheet (src/ui/buyAtChoice.tsx): the rows are radios, the label is the store's name without the price or the extra.
export const radioRows = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>("[role=radio]")];
export const rowLabel = (row: Element): string => row.querySelector(".rz-kaufen-name")?.firstChild?.textContent ?? "";
export const radioRow = (root: ParentNode, label: string): HTMLElement | undefined =>
  radioRows(root).find((r) => rowLabel(r) === label);
export const checkedRows = (root: ParentNode): string[] =>
  radioRows(root)
    .filter((r) => r.getAttribute("aria-checked") === "true")
    .map(rowLabel);
