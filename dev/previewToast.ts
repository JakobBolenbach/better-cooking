// Feedback of the preview without console output: a small notice at the bottom of the page, like Obsidian's own.
export function toast(text: string, ms = 3000) {
  let box = activeDocument.querySelector<HTMLElement>(".dev-toasts");
  box ??= activeDocument.body.createDiv({ cls: "dev-toasts" });
  const t = box.createDiv({ cls: "dev-toast", text });
  window.setTimeout(() => t.remove(), ms);
}
