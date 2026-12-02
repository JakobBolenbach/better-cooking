import { describe, expect, it } from "vitest";
import { FetchFailure, type BinaryResponse } from "../src/chains/types";
import {
  BINARY_BUDGET_BYTES,
  BINARY_MAX_RESPONSE_BYTES,
  BINARY_TIMEOUT_MS,
  createPriceGet,
  type BinaryTransport,
  type Clock,
} from "../src/priceFetch";

const HOSTS = ["assets.leaflets.schwarz", "www.lidl.de"];
const URL1 = "https://assets.leaflets.schwarz/leaflets/pdfs/a/x.pdf";
const bin = (bytes: number, status = 200): BinaryResponse => ({
  status,
  headers: {},
  data: new ArrayBuffer(Math.min(bytes, 64)),
  bytes,
});

function clockWith() {
  let t = 1_000_000;
  const timers: { ms: number; fn: () => void; live: boolean }[] = [];
  const clock: Clock = {
    now: () => t,
    sleep: async (ms) => void (t += ms),
    after: (ms, fn) => {
      const timer = { ms, fn, live: true };
      timers.push(timer);
      return () => (timer.live = false);
    },
  };
  return { clock, timers };
}

function setup(answer: () => Promise<BinaryResponse> | BinaryResponse = () => bin(10)) {
  const { clock, timers } = clockWith();
  const calls: string[] = [];
  const text: string[] = [];
  const binaryTransport: BinaryTransport = async (url) => {
    calls.push(url);
    return answer();
  };
  const f = createPriceGet(
    { hosts: HOSTS, maxBytes: 1000 },
    {
      binaryTransport,
      transport: async (url) => {
        text.push(url);
        return { status: 200, text: "ok", headers: {}, bytes: 2 };
      },
      clock,
    },
  );
  return { ...f, calls, text, timers };
}

describe("the binary path", () => {
  it("returns the bytes of one file and counts them, never as text, with the limits of one big file", async () => {
    const s = setup(() => bin(70_000_000));
    const res = await s.binary()(URL1);
    expect(res.bytes).toBe(70_000_000);
    expect(res.data).toBeInstanceOf(ArrayBuffer);
    expect(s.stats()).toMatchObject({ requests: 1, bytes: 70_000_000, urls: [URL1] });
    expect(BINARY_MAX_RESPONSE_BYTES).toBe(100 * 1024 * 1024);
    expect(BINARY_TIMEOUT_MS).toBe(180_000);
    expect(BINARY_BUDGET_BYTES).toBe(BINARY_MAX_RESPONSE_BYTES);
  });

  it("discards a file over the cap of 100 MB (the bytes still count)", async () => {
    const s = setup(() => bin(BINARY_MAX_RESPONSE_BYTES + 1));
    await expect(s.binary()(URL1)).rejects.toMatchObject({ kind: "tooLarge" });
    expect(s.stats().bytes).toBe(BINARY_MAX_RESPONSE_BYTES + 1);
  });

  it("allows exactly one such file per budget: a second one is a limit", async () => {
    const s = setup(() => bin(80_000_000));
    const get = s.binary();
    await get(URL1);
    await expect(get(URL1)).rejects.toMatchObject({ kind: "limit" });
    expect(s.calls).toHaveLength(1);
  });

  it("uses the same allowlist and public-address rule: only the chain's hosts, https", async () => {
    const s = setup();
    for (const url of [
      "https://evil.example/x.pdf",
      "http://assets.leaflets.schwarz/x.pdf",
      "https://127.0.0.1/x.pdf",
      "https://assets.leaflets.schwarz:8443/x.pdf",
    ])
      await expect(s.binary()(url), url).rejects.toMatchObject({ kind: "refused" });
    expect(s.calls).toEqual([]);
  });

  it("waits 180 s, not 30 s, then ends the run with a timeout", async () => {
    const s = setup(() => new Promise<BinaryResponse>(() => undefined));
    const done = s
      .binary()(URL1)
      .catch((e: unknown) => e);
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    const timer = s.timers.find((t) => t.live);
    expect(timer?.ms).toBe(180_000);
    timer?.fn();
    expect(await done).toMatchObject({ kind: "timeout" });
    expect(s.ended()).toBe(true);
    await expect(s.get("https://www.lidl.de/x")).rejects.toMatchObject({ kind: "timeout" });
  });

  it("a cancel ends a download in flight at once", async () => {
    const s = setup(() => new Promise<BinaryResponse>(() => undefined));
    const done = s
      .binary()(URL1)
      .catch((e: unknown) => e);
    await new Promise((r) => setTimeout(r, 0));
    s.cancel();
    expect(await done).toMatchObject({ kind: "cancelled" });
  });

  it("a refusal is blocked and not retried, and the text path is not used for the file", async () => {
    const s = setup(() => bin(0, 403));
    await expect(s.binary()(URL1)).rejects.toMatchObject({ kind: "blocked" });
    await expect(s.binary()(URL1)).rejects.toBeInstanceOf(FetchFailure);
    expect(s.calls).toHaveLength(1);
    expect(s.text).toEqual([]);
  });

  it("shares the one-at-a-time queue with the text requests", async () => {
    const s = setup();
    const order: string[] = [];
    await Promise.all([
      s
        .binary()(URL1)
        .then(() => order.push("file")),
      s.get("https://www.lidl.de/x").then(() => order.push("text")),
    ]);
    expect(order).toEqual(["file", "text"]);
  });
});
