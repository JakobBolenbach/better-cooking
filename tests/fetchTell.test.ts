// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Tell } from "../src/fetchTell";

describe("Tell", () => {
  let t = 0;
  const now = () => t;
  const advance = (ms: number) => {
    t += ms;
    vi.advanceTimersByTime(ms);
  };
  beforeEach(() => {
    vi.useFakeTimers();
    t = 10_000;
  });
  afterEach(() => vi.useRealTimers());

  it("tells at once for a change that is no count", () => {
    const tell = new Tell(250, now);
    const l = vi.fn();
    tell.subscribe(l);
    tell.tell();
    tell.tell();
    expect(l).toHaveBeenCalledTimes(2);
  });

  it("tells a burst of counts at most 4 times a second, and the last one is never lost", () => {
    const tell = new Tell(250, now);
    const l = vi.fn();
    tell.subscribe(l);
    for (let i = 0; i < 40; i++) {
      tell.tell(true);
      advance(25);
    }
    advance(300);
    // 40 counts over one second: at most 4 draws in that second (+1 for the first), then the held one.
    expect(l.mock.calls.length).toBeLessThanOrEqual(5);
    expect(l.mock.calls.length).toBeGreaterThanOrEqual(4);
    const before = l.mock.calls.length;
    tell.tell(true);
    tell.tell(true);
    advance(500);
    expect(l.mock.calls.length).toBeGreaterThan(before);
    advance(1000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("tells a step change at once and then drops the held call", () => {
    const tell = new Tell(250, now);
    const l = vi.fn();
    tell.subscribe(l);
    tell.tell(true);
    tell.tell(true);
    expect(l).toHaveBeenCalledTimes(1);
    tell.tell();
    expect(l).toHaveBeenCalledTimes(2);
    advance(1000);
    expect(l).toHaveBeenCalledTimes(2);
  });

  it("lets a listener stop", () => {
    const tell = new Tell(250, now);
    const l = vi.fn();
    const stop = tell.subscribe(l);
    stop();
    tell.tell();
    expect(l).not.toHaveBeenCalled();
  });
});
