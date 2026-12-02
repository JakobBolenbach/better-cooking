import { describe, expect, it } from "vitest";
import { addDays, changed, previewRows, spanRange } from "../../src/chains/offerWeek";
import type { FetchedProduct } from "../../src/chains/types";

const row = (id: string, from?: string): FetchedProduct => ({
  id,
  title: id,
  price: 1,
  kind: "offer",
  ...(from ? { from } : {}),
});

describe("offerWeek helpers", () => {
  it("adds days across months and years", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("says changed without rows", () => {
    expect(changed(["u"], "n")).toEqual({ status: "changed", products: [], urls: ["u"], note: "n" });
  });

  it("keeps only rows after this week and renames taken ids", () => {
    const taken = new Set(["a"]);
    const out = previewRows([row("a", "2026-12-07"), row("b", "2026-12-05"), row("c")], taken, "2026-12-06");
    expect(out.map((r) => r.id)).toEqual(["a-2026-12-07"]);
    expect(taken.has("a-2026-12-07")).toBe(true);
  });
});

describe("spanRange", () => {
  it("is the span from the first start to the last end, at most a week", () => {
    expect(spanRange("2026-11-30", "2026-12-05")).toEqual([{ from: "2026-11-30", until: "2026-12-05" }]);
    // one promotion that runs into the next week does not stretch the week
    expect(spanRange("2026-11-30", "2026-12-08")).toEqual([{ from: "2026-11-30", until: "2026-12-06" }]);
  });

  it("is empty without days or for an end before the start", () => {
    expect(spanRange(undefined, "2026-12-05")).toEqual([]);
    expect(spanRange("2026-12-05", undefined)).toEqual([]);
    expect(spanRange("2026-12-05", "2026-12-01")).toEqual([]);
  });
});
