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
});
