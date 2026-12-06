// The dialog of the command "Move my notes into Better Cooking" (ADR 0015): the preview of every move with its links and collisions, what the plugin
// cannot see, and one question. The lines are src/moveNotesText.ts; the Obsidian modal is `MoveDialog`.
import { Modal, Notice, type App } from "obsidian";
import { tr, type Lang } from "./i18n";
import { moveLines, moveWarnings } from "./moveNotesText";
import type { MoveNotes, MovePlan } from "./moveNotesService";

export class MoveDialog extends Modal {
  constructor(
    app: App,
    private plan: MovePlan,
    private mover: Pick<MoveNotes, "run">,
    private lang: Lang,
  ) {
    super(app);
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    this.setTitle(tr("moveTitle"));
    contentEl.createEl("p", { text: tr("moveIntro") });
    const list = contentEl.createEl("ul");
    for (const m of this.plan.items) {
      const [line, why] = moveLines(m, this.lang);
      const li = list.createEl("li", { text: line });
      if (why) li.createEl("p", { text: why, cls: "mod-warning" });
    }
    contentEl.createEl("p", { text: tr("moveWarnHead") });
    const warn = contentEl.createEl("ul");
    for (const w of moveWarnings(this.plan, this.lang)) warn.createEl("li", { text: w });
    const row = contentEl.createDiv({ cls: "modal-button-container" });
    const go = row.createEl("button", { text: tr("moveGo"), cls: "mod-cta" });
    go.disabled = !this.plan.items.some((m) => !m.collision) && !this.plan.clearMark;
    go.addEventListener("click", () => {
      go.disabled = true;
      void this.mover.run(this.plan).then((r) => {
        if (!r.failedAt) new Notice(tr("moveDone", { n: r.moved }));
        this.close();
      });
    });
    row.createEl("button", { text: tr("moveCancel") }).addEventListener("click", () => this.close());
  }

  onClose() {
    this.contentEl.empty();
  }
}

/** The command: reads the plan, tells if there is nothing to do, else opens the dialog. */
export async function openMoveDialog(app: App, mover: MoveNotes, lang: Lang) {
  const plan = await mover.plan();
  if (!plan.items.length && !plan.clearMark) {
    new Notice(tr("moveNothing"));
    return;
  }
  new MoveDialog(app, plan, mover, lang).open();
}
