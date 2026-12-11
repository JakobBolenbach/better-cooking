// A fake "obsidian" for the service tests of the improvements: files with a path, notices that are collected.
// A test file mocks with `vi.mock("obsidian", () => import("./stubs/obsidianFake"))` and the same for "../src/notice".
export const notices: string[] = [];
export const actions: { text: string; run: () => void }[] = [];

export class TFile {
  name: string;
  basename: string;
  extension: string;
  stat = { mtime: 1, size: 10 };
  constructor(public path: string) {
    this.name = path.split("/").pop()!;
    this.extension = this.name.includes(".") ? this.name.split(".").pop()! : "";
    this.basename = this.name.replace(/\.[^.]+$/, "");
  }
}

export class Notice {
  constructor(text: string) {
    notices.push(text);
  }
}

export const normalizePath = (p: string) => p;
export const requestUrl = () => undefined;

export function noticeWithAction(text: string, action?: { run: () => void }) {
  notices.push(text);
  if (action) actions.push({ text, run: action.run });
}

// --- Settings rows (#250): a `Setting` with controls that a test can read and fire, in a DOM (jsdom) ---

/** A control of a `Setting`: holds the value, and `fire` calls what `onChange` or `onClick` registered. */
export class FakeControl {
  value: string | boolean = "";
  options: Record<string, string> = {};
  placeholder = "";
  text = "";
  inputEl = document.createElement("input");
  buttonEl = document.createElement("button");
  private handler: ((v: never) => unknown) | undefined;
  setValue(v: string | boolean) {
    this.value = v;
    return this;
  }
  getValue() {
    return this.value;
  }
  addOptions(o: Record<string, string>) {
    this.options = o;
    return this;
  }
  setPlaceholder(p: string) {
    this.placeholder = p;
    return this;
  }
  setButtonText(t: string) {
    this.text = t;
    return this;
  }
  setDisabled() {
    return this;
  }
  setTooltip() {
    return this;
  }
  onChange(f: (v: never) => unknown) {
    this.handler = f;
    return this;
  }
  onClick(f: () => unknown) {
    this.handler = f;
    return this;
  }
  /** The user changed the control: the value is set and the registered function runs. */
  async fire(v?: string | boolean) {
    if (v !== undefined) this.value = v;
    await this.handler?.(this.value as never);
  }
}

export class Setting {
  settingEl = document.createElement("div");
  descEl = document.createElement("div");
  controls: FakeControl[] = [];
  constructor(container: HTMLElement) {
    container.appendChild(this.settingEl);
    this.settingEl.appendChild(this.descEl);
  }
  setName() {
    return this;
  }
  setHeading() {
    return this;
  }
  setDesc(text: string) {
    this.descEl.textContent = text;
    return this;
  }
  private add(cb: (c: FakeControl) => unknown) {
    const c = new FakeControl();
    this.controls.push(c);
    cb(c);
    return this;
  }
  addToggle = (cb: (c: FakeControl) => unknown) => this.add(cb);
  addDropdown = (cb: (c: FakeControl) => unknown) => this.add(cb);
  addText = (cb: (c: FakeControl) => unknown) => this.add(cb);
  addTextArea = (cb: (c: FakeControl) => unknown) => this.add(cb);
  addSearch = (cb: (c: FakeControl) => unknown) => this.add(cb);
  addButton = (cb: (c: FakeControl) => unknown) => this.add(cb);
}

export class AbstractInputSuggest {}
export class TFolder {}
export class App {}
