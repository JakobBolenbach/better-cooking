import { describe, expect, it } from "vitest";
import { RequestGate } from "../src/requestGate";

describe("RequestGate", () => {
  it("lets one service in at a time and the next one in after the first lets go", () => {
    const gate = new RequestGate();
    const release = gate.acquire("fetch");
    expect(release).toBeDefined();
    expect(gate.held()).toBe("fetch");
    expect(gate.acquire("search")).toBeUndefined();
    expect(gate.acquire("fetch")).toBeUndefined();
    release!();
    expect(gate.held()).toBeNull();
    expect(gate.acquire("search")).toBeDefined();
  });
  it("a late second release does not let go of the next holder", () => {
    const gate = new RequestGate();
    const first = gate.acquire("fetch")!;
    first();
    gate.acquire("search");
    first();
    expect(gate.held()).toBe("search");
  });
  it("tells listeners when it is taken and let go, and stops when asked", () => {
    const gate = new RequestGate();
    let n = 0;
    const stop = gate.subscribe(() => n++);
    gate.acquire("search")!();
    expect(n).toBe(2);
    stop();
    gate.acquire("fetch");
    expect(n).toBe(2);
  });
});
