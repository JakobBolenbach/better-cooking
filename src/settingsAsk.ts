// The visible question in Obsidian's settings tab (#572): a sentence and two buttons, "Remove …" (warning color) and "Cancel".
// Escape and "Cancel" close it and call `onClose` (the caller returns the focus); the first button is locked after its click,
// so a second click cannot act twice. The list "My AIs" and the field of the AI key use it; the view draws its own.
import { tr } from "./i18n";

let counter = 0;

export function drawAsk(
  parent: HTMLElement,
  o: { text: string; confirm: string; onConfirm: () => unknown; onClose: () => void },
): HTMLElement {
  const id = `rz-tab-frage-${++counter}`;
  const ask = parent.createDiv({
    cls: "rz-tab-ki-frage",
    attr: { role: "group", tabindex: "-1", "aria-labelledby": id },
  });
  ask.createEl("p", { text: o.text, attr: { id } });
  const actions = ask.createDiv({ cls: "rz-tab-ki-knoepfe" });
  const yes = actions.createEl("button", { text: o.confirm, cls: "mod-warning" });
  const no = actions.createEl("button", { text: tr("cancel") });
  const close = () => {
    ask.remove();
    o.onClose();
  };
  yes.addEventListener("click", () => {
    yes.disabled = true;
    void Promise.resolve(o.onConfirm()).finally(() => (yes.disabled = false));
  });
  no.addEventListener("click", close);
  ask.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    close();
  });
  ask.focus();
  return ask;
}
