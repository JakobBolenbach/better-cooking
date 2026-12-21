import { describe, expect, it } from "vitest";
import { createHostPace } from "../src/hostPace";
import { FetchFailure, type BinaryResponse } from "../src/chains/types";
import {
  BINARY_BUDGET_BYTES,
  BINARY_MAX_RESPONSE_BYTES,
  BINARY_SLOW_MS,
  BINARY_STALE_MS,
  BINARY_TIMEOUT_MS,
  createPriceGet,
  type BinaryTransport,
  type Clock,
} from "../src/priceFetch";

const HOSTS = ["assets.leaflets.schwarz", "www.lidl.de"];
const URL1 = "https://assets.leaflets.schwarz/leaflets/pdfs/a/x.pdf";
const bin = (bytes: number, status = 200): BinaryResponse => ({
  status,
  headers: { "content-type": "application/pdf" },
  data: new TextEncoder().encode("%PDF-1.7 test".padEnd(Math.min(bytes, 64), " ")).buffer,
  bytes,
});
const page = (
  text: string,
  status = 200,
  headers: Record<string, string> = { "content-type": "text/html" },
): BinaryResponse => {
  const data = new TextEncoder().encode(text).buffer;
  return { status, headers, data, bytes: data.byteLength };
};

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
    expect(BINARY_SLOW_MS).toBe(180_000);
    expect(BINARY_TIMEOUT_MS).toBe(600_000);
    expect(BINARY_BUDGET_BYTES).toBe(BINARY_MAX_RESPONSE_BYTES);
  });

  it("discards a file over the cap of 100 MB (the bytes still count)", async () => {
    const s = setup(() => bin(BINARY_MAX_RESPONSE_BYTES + 1));
    await expect(s.binary()(URL1)).rejects.toMatchObject({ kind: "tooLarge" });
    expect(s.stats().bytes).toBe(BINARY_MAX_RESPONSE_BYTES + 1);
  });

  it("allows exactly one such file per budget: a second one waits for the next run", async () => {
    const s = setup(() => bin(80_000_000));
    const get = s.binary();
    await get(URL1);
    await expect(get(URL1)).rejects.toMatchObject({ kind: "another" });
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

  it("is slow after 180 s and still waited for, and ends the run with a timeout 600 s after the request started", async () => {
    const s = setup(() => new Promise<BinaryResponse>(() => undefined));
    let slow = 0;
    const done = s
      .binary(undefined, { onSlow: () => slow++ })(URL1)
      .catch((e: unknown) => e);
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    const live = s.timers.filter((t) => t.live);
    expect(live.map((t) => t.ms).sort((x, y) => x - y)).toEqual([180_000, 600_000, BINARY_STALE_MS]);
    live.find((t) => t.ms === 180_000)?.fn();
    expect(slow).toBe(1);
    await new Promise((r) => setTimeout(r, 0));
    expect(s.ended()).toBe(false);
    live.find((t) => t.ms === 600_000)?.fn();
    expect(await done).toMatchObject({ kind: "timeout" });
    expect(s.ended()).toBe(true);
    await expect(s.get("https://www.lidl.de/x")).rejects.toMatchObject({ kind: "timeout" });
  });

  it("parses nothing of a body that arrives after the cap, but tells it (a delivered body that is discarded); a transfer that fails later is told as none", async () => {
    for (const [late, end] of [
      [() => bin(70_000_000), "body"],
      [() => Promise.reject(new Error("lost")), "none"],
      [() => bin(0, 503), "none"],
    ] as const) {
      let release: () => void = () => undefined;
      const s = setup(
        () =>
          new Promise<BinaryResponse>((resolve, reject) => {
            release = () => void Promise.resolve(late()).then(resolve, reject);
          }),
      );
      const ends: string[] = [];
      const done = s
        .binary(undefined, { onLate: (e) => ends.push(e) })(URL1)
        .catch((e: unknown) => e);
      await new Promise((r) => setTimeout(r, 0));
      s.timers.find((t) => t.live && t.ms === 600_000)?.fn();
      expect(await done).toMatchObject({ kind: "timeout" });
      expect(ends).toEqual([]);
      release();
      await new Promise((r) => setTimeout(r, 0));
      expect(ends).toEqual([end]);
    }
  });

  it("a cancel that wins the race against an answer that is already in still tells that body (it was delivered)", async () => {
    let cancel: () => void = () => undefined;
    const s = setup(() => {
      cancel();
      return bin(70_000_000);
    });
    cancel = () => s.cancel();
    const ends: string[] = [];
    const out = await s
      .binary(undefined, { onLate: (e) => ends.push(e) })(URL1)
      .then(
        () => "ok",
        (e: unknown) => e,
      );
    await new Promise((r) => setTimeout(r, 0));
    expect(out).not.toBe("ok");
    expect(ends).toEqual(["body"]);
  });

  it("tells nothing late of a transfer that ended before the run gave up", async () => {
    const s = setup(() => bin(70_000_000));
    const ends: string[] = [];
    await s.binary(undefined, { onLate: (e) => ends.push(e) })(URL1);
    await new Promise((r) => setTimeout(r, 0));
    expect(ends).toEqual([]);
  });

  it("a hung transfer no longer holds the host after twice the cap: a later download may start (no lock for the session)", async () => {
    const pace = createHostPace();
    const calls: string[] = [];
    let t = 1_000_000;
    const timers: { ms: number; fn: () => void }[] = [];
    const clock: Clock = {
      now: () => t,
      sleep: async (ms) => void (t += ms),
      after: (ms, fn) => (timers.push({ ms, fn }), () => undefined),
    };
    const hang: BinaryTransport = async (url) => {
      calls.push(url);
      return calls.length === 1 ? new Promise<BinaryResponse>(() => undefined) : bin(64);
    };
    const make = () => createPriceGet({ hosts: HOSTS, maxBytes: 1000 }, { binaryTransport: hang, clock, pace });
    const first = make();
    void first
      .binary()(URL1)
      .catch(() => undefined);
    await new Promise((r) => setTimeout(r, 0));
    first.cancel();
    await expect(make().binary()(URL1)).rejects.toMatchObject({ kind: "busy" });
    // The hold of the host ends at the stale limit: the transport never answered, the host is free again.
    t += BINARY_STALE_MS + 1;
    timers.find((x) => x.ms === BINARY_STALE_MS)?.fn();
    expect(await make().binary()(URL1)).toMatchObject({ status: 200 });
    expect(calls).toHaveLength(2);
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

  it("counts the file per run, not per call of binary(): a second binary() of the same run waits for the next run, also when both are asked at once", async () => {
    const s = setup(() => bin(80_000_000));
    const [first, second, third] = await Promise.allSettled([s.binary()(URL1), s.binary()(URL1), s.binary()(URL1)]);
    expect(first.status).toBe("fulfilled");
    expect(second).toMatchObject({ status: "rejected", reason: { kind: "another" } });
    expect(third).toMatchObject({ status: "rejected", reason: { kind: "another" } });
    expect(s.calls).toHaveLength(1);
  });

  it("does not keep the body after the answer: what goes into the request queue resolves to nothing, for the file and for a page", async () => {
    const queued: Promise<unknown>[] = [];
    const get = createPriceGet(
      { hosts: HOSTS, maxBytes: 1000 },
      {
        binaryTransport: async () => bin(64),
        transport: async () => ({ status: 200, text: "ok", headers: {}, bytes: 2 }),
        clock: clockWith().clock,
        onQueued: (p) => void queued.push(p),
      },
    );
    await get.binary()(URL1);
    await get.get("https://www.lidl.de/x");
    expect(queued).toHaveLength(2);
    expect(await Promise.all(queued)).toEqual([undefined, undefined]);
  });

  it("starts no second file while an earlier transfer still runs in the background (after a cancel or the timeout), and says so", async () => {
    const pace = createHostPace();
    const calls: string[] = [];
    const hang: BinaryTransport = async (url) => {
      calls.push(url);
      return new Promise<BinaryResponse>(() => undefined);
    };
    const make = () =>
      createPriceGet({ hosts: HOSTS, maxBytes: 1000 }, { binaryTransport: hang, clock: clockWith().clock, pace });
    const first = make();
    const done = first
      .binary()(URL1)
      .catch((e: unknown) => e);
    await new Promise((r) => setTimeout(r, 0));
    first.cancel();
    expect(await done).toMatchObject({ kind: "cancelled" });
    // the next run (a new `PriceGet`, the same pace) is not made to wait and does not download on top
    await expect(make().binary()(URL1)).rejects.toMatchObject({ kind: "busy" });
    expect(calls).toHaveLength(1);
  });

  it("sees a challenge page with status 200 as a refusal and never asks that host again", async () => {
    const s = setup(() => page("<html><title>Just a moment...</title> Checking your browser before accessing</html>"));
    await expect(s.binary()(URL1)).rejects.toMatchObject({ kind: "blocked" });
    await expect(s.get("https://assets.leaflets.schwarz/x")).rejects.toMatchObject({ kind: "blocked" });
    expect(s.calls).toHaveLength(1);
  });

  it("does not hand a body that is no PDF to the reader, whatever the status 200 says", async () => {
    for (const answer of [
      page("<html>nothing to see</html>"),
      page("not a pdf at all", 200, { "content-type": "application/pdf" }),
      page("%PDF-1.7 pretend", 200, { "content-type": "text/html" }),
      page(""),
    ]) {
      const s = setup(() => answer);
      await expect(s.binary()(URL1)).rejects.toMatchObject({ kind: "unexpected" });
    }
  });

  it("lets a 404 of the file through as an answer (the file is gone)", async () => {
    const s = setup(() => page("gone", 404));
    expect(await s.binary()(URL1)).toMatchObject({ status: 404 });
  });
});
