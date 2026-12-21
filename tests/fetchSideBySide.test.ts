import { describe, expect, it } from "vitest";
import { EXPECTED_REQUESTS, runLargeLast, runSideBySide, startOrder } from "../src/fetchSideBySide";

const t = (id: string) => ({ id });

describe("startOrder", () => {
  it("starts the chain that asks the fewest requests first, the Stores note's order among equals", () => {
    const order = startOrder(["aldi-sued", "penny", "kaufland", "aldi-nord", "fristo", "globus"].map(t));
    expect(order.map((x) => x.id)).toEqual(["kaufland", "fristo", "globus", "penny", "aldi-nord", "aldi-sued"]);
    expect(startOrder(["lidl", "other"].map(t)).map((x) => x.id)).toEqual(["lidl", "other"]);
  });
  it("puts a chain it does not know after the known ones and does not change its input", () => {
    const input = [t("new"), t("aldi-sued"), t("kaufland")];
    expect(startOrder(input).map((x) => x.id)).toEqual(["kaufland", "aldi-sued", "new"]);
    expect(input.map((x) => x.id)).toEqual(["new", "aldi-sued", "kaufland"]);
  });
  it("has a count for every chain that is fetched in a normal run", () => {
    for (const id of ["kaufland", "fristo", "globus", "penny", "aldi-sued", "aldi-nord"])
      expect(EXPECTED_REQUESTS[id]).toBeGreaterThan(0);
  });
});

describe("runSideBySide", () => {
  it("starts all at once in start order and gives the results in the order given", async () => {
    const started: string[] = [];
    const release: Record<string, () => void> = {};
    const out = runSideBySide(["aldi-sued", "kaufland"].map(t), (x) => {
      started.push(x.id);
      return new Promise<string>((resolve) => (release[x.id] = () => resolve(x.id)));
    });
    expect(started).toEqual(["kaufland", "aldi-sued"]);
    release["kaufland"]();
    release["aldi-sued"]();
    expect(await out).toEqual(["aldi-sued", "kaufland"]);
  });
  it("lets the others end when one fails, then throws the first failure", async () => {
    const ended: string[] = [];
    const out = runSideBySide(["kaufland", "penny"].map(t), async (x) => {
      if (x.id === "kaufland") throw new Error("boom");
      await new Promise((r) => setTimeout(r, 5));
      ended.push(x.id);
    });
    await expect(out).rejects.toThrow("boom");
    expect(ended).toEqual(["penny"]);
  });
  it("turns a failure into that target's own result with `onError` and keeps the others", async () => {
    const out = await runSideBySide(
      ["kaufland", "penny"].map(t),
      async (x) => {
        if (x.id === "kaufland") throw new Error("boom");
        return `ok ${x.id}`;
      },
      (x, e) => `failed ${x.id}: ${(e as Error).message}`,
    );
    expect(out).toEqual(["failed kaufland: boom", "ok penny"]);
  });
  it("does nothing for no target", async () => {
    expect(await runSideBySide([], async () => 1)).toEqual([]);
  });
});

describe("runLargeLast", () => {
  it("starts the chosen targets only when all the others are done and keeps the order of the targets", async () => {
    const log: string[] = [];
    const work = async (t: { id: string }) => {
      log.push(`start ${t.id}`);
      await new Promise((r) => setTimeout(r, t.id === "lidl" ? 0 : 5));
      log.push(`end ${t.id}`);
      return t.id;
    };
    const got = await runLargeLast([{ id: "lidl" }, { id: "kaufland" }, { id: "penny" }], (t) => t.id === "lidl", work);
    expect(got).toEqual(["lidl", "kaufland", "penny"]);
    expect(log.indexOf("start lidl")).toBeGreaterThan(log.indexOf("end kaufland"));
    expect(log.indexOf("start lidl")).toBeGreaterThan(log.indexOf("end penny"));
  });
});
