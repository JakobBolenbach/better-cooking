// The "obsidian" module as the Lidl service tests need it (a vault file class, a notice, the request and PDF functions as stubs). A test file uses it as
// `vi.mock("obsidian", async () => (await import("./fetchLidlObsidian")).obsidianFake());`
import { vi } from "vitest";

export function obsidianFake() {
  class TFile {
    name: string;
    basename: string;
    extension: string;
    stat = { mtime: 1 };
    parent: { path: string };
    constructor(public path: string) {
      this.name = path.split("/").pop()!;
      this.extension = this.name.split(".").pop()!;
      this.basename = this.name.slice(0, -this.extension.length - 1);
      this.parent = { path: path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "" };
    }
  }
  class Notice {
    constructor(_message?: string) {}
  }
  return { TFile, Notice, normalizePath: (p: string) => p, requestUrl: vi.fn(), loadPdfJs: vi.fn() };
}
