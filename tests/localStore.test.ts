import { describe, expect, it, vi } from "vitest";
import { watched } from "../src/localStore";

describe("a watched store", () => {
  it("counts its writes and tells the subscribers after each, until they stop", () => {
    let value: unknown;
    const s = watched({ load: () => value, save: (v) => void (value = v) });
    const fn = vi.fn();
    const stop = s.subscribe(fn);
    expect(s.version()).toBe(0);
    s.save({ a: 1 });
    expect(value).toEqual({ a: 1 });
    expect(s.load()).toEqual({ a: 1 });
    expect(s.version()).toBe(1);
    expect(fn).toHaveBeenCalledTimes(1);
    stop();
    s.save(2);
    expect(s.version()).toBe(2);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("a listener that throws stops neither the other listeners nor the save", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const s = watched({ load: () => undefined, save: () => {} });
    const after = vi.fn();
    s.subscribe(() => {
      throw new Error("boom");
    });
    s.subscribe(after);
    expect(() => s.save(1)).not.toThrow();
    expect(after).toHaveBeenCalledTimes(1);
    expect(s.version()).toBe(1);
    err.mockRestore();
  });
});
