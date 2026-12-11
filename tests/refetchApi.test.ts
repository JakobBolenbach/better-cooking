import { describe, expect, it, vi } from "vitest";
import { refetchApi } from "../src/refetchApi";

describe("refetchApi", () => {
  it("hands the parts the user chose to replace on to the refetcher, and the result to the notice", async () => {
    const apply = vi.fn(async () => ({ ok: true, message: "Aktualisiert" }));
    const notify = vi.fn();
    const api = refetchApi({ preview: vi.fn(), cancel: vi.fn(), apply }, notify);
    const r = await api.apply("Recipes/A.md", ["ingredients", "title"], ["steps"]);
    expect(apply).toHaveBeenCalledWith("Recipes/A.md", ["ingredients", "title"], ["steps"]);
    expect(r.ok).toBe(true);
    expect(notify).toHaveBeenCalledWith("Aktualisiert");
  });

  it("offers Undo with what was written instead of a plain notice", async () => {
    const merged = { before: "a", after: "b" };
    const apply = vi.fn(async () => ({ ok: true, message: "Aktualisiert", merged }));
    const notify = vi.fn();
    const offerUndo = vi.fn();
    const api = refetchApi({ preview: vi.fn(), cancel: vi.fn(), apply }, notify, offerUndo);
    await api.apply("Recipes/A.md", []);
    expect(offerUndo).toHaveBeenCalledWith("Recipes/A.md", "Aktualisiert", merged);
    expect(notify).not.toHaveBeenCalled();
  });

  it("shows no notice for a failure and passes preview and cancel through", async () => {
    const preview = vi.fn(async () => ({ ok: false as const, message: "x" }));
    const cancel = vi.fn();
    const notify = vi.fn();
    const api = refetchApi({ preview, cancel, apply: async () => ({ ok: false, message: "nein" }) }, notify);
    await api.apply("a", []);
    await api.preview("a", true, "ab12cd34");
    api.cancel("a");
    expect(notify).not.toHaveBeenCalled();
    expect(preview).toHaveBeenCalledWith("a", true, "ab12cd34");
    expect(cancel).toHaveBeenCalledWith("a");
  });
});
