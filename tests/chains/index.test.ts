import { describe, expect, it } from "vitest";
import { CHAINS, chainOf } from "../../src/chains";

describe("chain registry", () => {
  it("knows the chains by their slug", () => {
    expect(CHAINS.map((c) => c.id)).toEqual([
      "aldi-nord",
      "aldi-sued",
      "penny",
      "kaufland",
      "globus",
      "fristo",
      "lidl",
      "edeka",
      "rewe",
    ]);
    for (const c of CHAINS) expect(chainOf(c.id)?.id).toBe(c.id);
  });
  it("reads the spellings a person might write", () => {
    expect(chainOf("Aldi Nord")?.id).toBe("aldi-nord");
    expect(chainOf("ALDI-NORD")?.id).toBe("aldi-nord");
    expect(chainOf("aldinord")?.id).toBe("aldi-nord");
    expect(chainOf(" Penny ")?.id).toBe("penny");
    expect(chainOf("Aldi Süd")?.id).toBe("aldi-sued");
    expect(chainOf("Aldi Sued")?.id).toBe("aldi-sued");
    expect(chainOf("aldi-sued")?.id).toBe("aldi-sued");
    expect(chainOf("ALDI SÜD")?.id).toBe("aldi-sued");
    expect(chainOf(" FRISTO ")?.id).toBe("fristo");
    expect(chainOf("EDEKA")?.id).toBe("edeka");
    expect(chainOf(" edeka ")?.id).toBe("edeka");
    expect(chainOf("aldi")).toBeUndefined();
  });
  it("gives nothing for a chain that is not built or no value", () => {
    expect(chainOf("netto")).toBeUndefined();
    expect(chainOf("")).toBeUndefined();
    expect(chainOf(undefined)).toBeUndefined();
    expect(chainOf("__proto__")).toBeUndefined();
  });
});
