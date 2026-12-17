// The one-time line about the Lidl flyer (ADR 0012 D13, #676): a device that was not told yet sees it with the first run that reads the flyer, once, and no
// question; a device that confirmed the first-run notice with the size is not told again. The pure rule and the service over a fake vault.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async () => (await import("./fetchLidlObsidian")).obsidianFake());

import { chainTargets } from "../src/chainUse";
import { lidlNoteDue } from "../src/fetchLidlNote";
import { trIn } from "../src/i18n";
import { makeTimers, setup, STORES, WITH_ALDI } from "./fetchLidlHarness";

const DAY = "2026-12-02";
const targets = (stores = STORES) => chainTargets(stores, {}, DAY);

describe("whether a run reads the flyer", () => {
  it("a Lidl target without a note has the flyer due", () => {
    expect(lidlNoteDue(targets(), {}, DAY, false)).toBe(true);
  });
  it("no Lidl target: nothing to say", () => {
    const aldi = WITH_ALDI.replace(/## Lidl Musterstadt[\s\S]*$/, "");
    expect(lidlNoteDue(targets(aldi), {}, DAY, false)).toBe(false);
  });
  it("a chain held back by a note per store of the beta or a foreign note reads nothing", () => {
    expect(lidlNoteDue(targets(), {}, DAY, false, new Set(["lidl"]))).toBe(false);
    expect(lidlNoteDue(targets(), { lidl: "# my own text\n" }, DAY, false)).toBe(false);
  });
});

describe("the line in the bar", () => {
  const timers = makeTimers();
  beforeAll(() => vi.stubGlobal("window", timers.window));
  beforeEach(timers.reset);
  afterAll(() => vi.unstubAllGlobals());

  const device = () => {
    let told: unknown;
    return { store: { load: () => told, save: (v: unknown) => void (told = v) }, told: () => told };
  };

  it("comes with the first run that reads the flyer, once, and is remembered on the device", async () => {
    const d = device();
    const r = setup({ host: { lidlNote: d.store } });
    expect(r.fetcher.state().lidlNote).toBeUndefined();
    const seen: boolean[] = [];
    r.fetcher.subscribe(() => seen.push(r.fetcher.state().lidlNote === true && r.fetcher.state().running));
    await r.fetcher.run();
    expect(seen).toContain(true);
    expect(r.fetcher.state().lidlNote).toBe(true);
    expect(d.told()).toBe(true);
    // a week later (new flyer due again, a note that is not fresh): no line this time
    r.setNow(new Date(2026, 11, 3, 9, 30));
    await r.fetcher.run({ force: true });
    expect(r.fetcher.state().lidlNote).toBeUndefined();
  });

  it("is not shown by a run that does not read the flyer (a store of another chain only, or a flyer that is current)", async () => {
    const only = setup({
      stores: WITH_ALDI.replace(/## Lidl Musterstadt[\s\S]*$/, ""),
      host: { lidlNote: device().store },
    });
    await only.fetcher.run();
    expect(only.fetcher.state().lidlNote).toBeUndefined();
    const first = setup();
    await first.fetcher.run();
    const d = device();
    const current = setup({
      notes: { "Prices/Lidl.md": first.texts.get("Prices/Lidl.md")! },
      host: { lidlNote: d.store },
    });
    await current.fetcher.run();
    expect(current.fetcher.state().lidlNote).toBeUndefined();
    expect(d.told()).toBeUndefined();
  });

  it("is not shown to a device that confirmed the first-run notice that names the size", async () => {
    const d = device();
    const r = setup({ stores: WITH_ALDI, host: { lidlNote: d.store } });
    r.fetcher.confirmLidl();
    await r.fetcher.run();
    expect(r.fetcher.state().lidlNote).toBeUndefined();
    expect(r.downloads).toHaveLength(1);
  });

  it("an automatic try shows it too (the line is no question and starts nothing)", async () => {
    const d = device();
    const r = setup({
      shopping: "# List\n\n- [ ] 1 kg Orangen\n",
      host: { lidlNote: d.store, autoSwitch: { load: () => true, save: () => undefined } },
    });
    await r.fetcher.auto();
    expect(r.fetcher.state().lidlNote).toBe(true);
    expect(r.downloads).toHaveLength(1);
  });

  it("says the size in both languages, factually", () => {
    expect(trIn("de", "fetchLidlNote")).toBe(
      "Der Lidl-Prospekt kommt jetzt mit dem normalen Preisholen, etwa 70 bis 85 MB je Woche.",
    );
    expect(trIn("en", "fetchLidlNote")).toBe(
      "The Lidl flyer now comes with the normal price fetch, about 70 to 85 MB a week.",
    );
    expect(trIn("de", "fetchLargeMemory")).toContain("Arbeitsspeicher");
  });
});
