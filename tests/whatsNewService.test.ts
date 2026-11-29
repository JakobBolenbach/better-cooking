import { describe, expect, it } from "vitest";
import { WhatsNewState } from "../src/whatsNewService";
import type { Release } from "../src/whatsNew";

const RS: Release[] = [
  { version: "1.1.0", en: ["a"], de: ["a"] },
  { version: "1.2.0", en: ["b"], de: ["b"] },
];
function device(stored?: unknown) {
  const box = { value: stored, saves: 0 };
  const store = {
    load: () => box.value,
    save: (v: unknown) => {
      box.value = v;
      box.saves++;
    },
  };
  return { box, store };
}
const make = (d: ReturnType<typeof device>, o: { current: string; hasSettings?: boolean; enabled?: boolean }) =>
  new WhatsNewState({ store: d.store, hasSettings: true, enabled: true, releases: RS, ...o });

describe("WhatsNewState", () => {
  it("new installation: nothing pending, version stored at once", () => {
    const d = device();
    const s = make(d, { current: "1.1.0", hasSettings: false });
    expect(s.pending()).toEqual([]);
    expect(d.box.value).toBe("1.1.0");
  });
  it("update: pending until seen; the version is stored only then, and once", () => {
    const d = device("1.0.3");
    const s = make(d, { current: "1.2.0" });
    expect(s.pending().map((r) => r.version)).toEqual(["1.2.0", "1.1.0"]);
    expect(d.box.value).toBe("1.0.3");
    s.seen();
    s.seen();
    expect(s.pending()).toEqual([]);
    expect(d.box.value).toBe("1.2.0");
    expect(d.box.saves).toBe(1);
  });
  it("not seen (view closed): the hint comes again at the next start", () => {
    const d = device("1.0.3");
    make(d, { current: "1.1.0" });
    expect(make(d, { current: "1.1.0" }).pending()).toHaveLength(1);
  });
  it("after seeing, the next start shows nothing", () => {
    const d = device("1.0.3");
    make(d, { current: "1.1.0" }).seen();
    expect(make(d, { current: "1.1.0" }).pending()).toEqual([]);
  });
  it("all() lists every release up to the installed version, for the command", () => {
    const s = make(device("1.1.0"), { current: "1.1.5" });
    expect(s.all().map((r) => r.version)).toEqual(["1.1.0"]);
  });
  it("a storage that throws does not break anything", () => {
    const store = {
      load: (): unknown => {
        throw new Error("blocked");
      },
      save: () => {
        throw new Error("blocked");
      },
    };
    const s = new WhatsNewState({ store, current: "1.1.0", hasSettings: true, enabled: true, releases: RS });
    expect(s.pending()).toHaveLength(1);
    expect(() => s.seen()).not.toThrow();
  });
});
