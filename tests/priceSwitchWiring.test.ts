// The wiring of the experimental price comparison (ADR 0020): what the view hands the App from the setting, and what the plugin does when the setting
// is switched off. The plugin is a stand-in that answers anything the props do not look at.
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async () => ({
  ...(await import("./stubs/obsidianFake")),
  Platform: { isMobile: false, isDesktopApp: true },
}));

import { DEFAULTS } from "../src/settings";
import { stopIfOff } from "../src/priceSwitch";
import { RequestGate } from "../src/requestGate";
import { appProps, type ViewHost, type ViewState } from "../src/viewProps";

/** Anything can be read from it and called; what the test looks at is set by hand. */
const anything = (): never =>
  new Proxy(function () {}, {
    get: (_t, k) => (k === "then" ? undefined : anything()),
    apply: () => anything(),
  }) as never;

const propsFor = (shopExperimental: boolean) => {
  const settings = { ...DEFAULTS, shopExperimental };
  const plugin = new Proxy(
    { settings },
    { get: (t, k) => (k in t ? (t as Record<PropertyKey, unknown>)[k] : anything()) },
  );
  const state: ViewState = {
    recipes: [],
    all: [],
    failures: [],
    shopping: "",
    plan: "",
    stores: "",
    catalogs: {},
    cards: "",
    start: undefined,
    goto: undefined,
    renamed: undefined,
  };
  return appProps(
    { plugin, app: anything(), notes: anything(), known: anything() } as unknown as ViewHost,
    state,
    "hell",
  );
};

describe("what the view hands the App", () => {
  it("passes the setting, the price book box and a tile transport that follow it", async () => {
    const off = propsFor(false);
    expect(off.priceComparison).toBe(false);
    expect(off.receipts?.priceBook).toBe(false);
    await expect(off.routeKit!.fetchTile("https://tile.openstreetmap.org/1/1/1.png", {})).rejects.toThrow(/off/);

    const on = propsFor(true);
    expect(on.priceComparison).toBe(true);
    expect(on.receipts?.priceBook).toBe(true);
    // On, the request is made (the stand-in of Obsidian answers it however it likes); it is not refused for the setting.
    await Promise.resolve(on.routeKit!.fetchTile("https://tile.openstreetmap.org/1/1/1.png", {})).catch((e: unknown) =>
      expect(String(e)).not.toMatch(/price comparison is off/),
    );
  });
});

describe("switching the setting off", () => {
  it("cancels the services that are on, and does nothing while it is on", () => {
    const a = { cancel: vi.fn() };
    const b = { cancel: vi.fn() };
    stopIfOff({ shopExperimental: true }, a, b);
    expect(a.cancel).not.toHaveBeenCalled();
    stopIfOff({ shopExperimental: false }, a, b);
    stopIfOff({}, a);
    expect(a.cancel).toHaveBeenCalledTimes(2);
    expect(b.cancel).toHaveBeenCalledTimes(1);
  });
  it("refuses every request after it, at the gate the services share", () => {
    let on = true;
    const gate = new RequestGate(() => on);
    expect(gate.pace.allowed?.()).toBe(true);
    on = false;
    expect(gate.pace.allowed?.()).toBe(false);
    expect(new RequestGate().pace.allowed).toBeUndefined();
  });
});
