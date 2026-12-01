import { describe, expect, it } from "vitest";
import { formatTimestamp, parseTimestamp, readMarkers, stripMarkers } from "../src/evidenceMarkers";

describe("evidence markers", () => {
  it("reads video markers", () => {
    expect(readMarkers("Teig kneten. (Video 0:12)")).toEqual({ assumed: false, videoSec: 12 });
    expect(readMarkers("Backen (Video 12:05)").videoSec).toBe(725);
  });

  it("reads assumption markers in both languages, with reason", () => {
    expect(readMarkers("Backen. (Annahme: Zeit fehlt)")).toEqual({ assumed: true, why: "Zeit fehlt" });
    expect(readMarkers("Bake. (Assumption: no time given)")).toEqual({ assumed: true, why: "no time given" });
    expect(readMarkers("Bake. (assumption: x)").assumed).toBe(true);
  });

  it("accepts the legacy marker without a colon", () => {
    expect(readMarkers("Backen. (Annahme)")).toEqual({ assumed: true });
    expect(readMarkers("Bake. (Assumption)")).toEqual({ assumed: true });
  });

  it("does not take look-alikes", () => {
    for (const s of [
      "Annahme: x",
      "(Annahmen: x)",
      "(Video 0:99)",
      "(Video 12)",
      "(Video 0:5)",
      "[Annahme]",
      "(Video  0:12)",
    ])
      expect(readMarkers(s)).toEqual({ assumed: false });
  });

  it("an assumption marker wins over a video marker", () => {
    expect(readMarkers("x (Video 0:01) (Annahme: y)")).toEqual({ assumed: true, why: "y", videoSec: 1 });
  });

  it("strips markers", () => {
    expect(stripMarkers("Backen  (Video 0:12) (Annahme) (Assumption: a)")).toBe("Backen");
  });

  it("strips markers that the removal of another marker joined, and long runs of white space stay cheap", () => {
    expect(stripMarkers("a (Vid(Video 0:01)eo 0:03) b")).toBe("a b");
    const t0 = Date.now();
    const ws = "(Annahme:" + " \t".repeat(100000);
    readMarkers(ws);
    stripMarkers(ws + ")");
    expect(readMarkers("(Annahme:   viel Platz  )").why).toBe("viel Platz");
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it("hostile long input stays cheap", () => {
    const long = "(Annahme: " + "(".repeat(100000);
    const t0 = Date.now();
    readMarkers(long);
    stripMarkers(long);
    expect(Date.now() - t0).toBeLessThan(500);
  });

  it("timestamps", () => {
    expect(parseTimestamp("0:12")).toBe(12);
    expect(parseTimestamp(" 1:05 ")).toBe(65);
    for (const bad of ["0:60", "12", "1:2", "-1:00", "1:00:00", "", 5, null, undefined, {}])
      expect(parseTimestamp(bad)).toBeUndefined();
    expect(formatTimestamp(65)).toBe("1:05");
    expect(formatTimestamp(7)).toBe("0:07");
  });
});
