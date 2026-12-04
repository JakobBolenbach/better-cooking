// @vitest-environment jsdom
// The progress list of a running "Fetch prices" (#393): one line per chain with step, requests and seconds; the time left only when it can be worked out; a polite
// live region that changes when a chain is done and not at every request.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import type { StoreProgress } from "../src/fetchProgress";
import { setLanguage } from "../src/i18n";
import { ProgressList } from "../src/ui/fetchProgressList";

const T0 = Date.UTC(2026, 11, 4, 10, 0, 0);
const count = (done: number, total?: number) => ({
  sent: done + 1,
  done,
  ...(total !== undefined ? { total } : {}),
  answers: done,
  answerMs: done * 800,
});
const stores = (over: Partial<StoreProgress>[] = []): StoreProgress[] =>
  [
    { id: "kaufland", name: "Kaufland", step: "done", began: T0, until: T0 + 3_000, requests: count(2, 2) },
    { id: "penny", name: "Penny", step: "offers", began: T0, later: false, requests: count(7, 18) },
    { id: "globus", name: "Globus", step: "offers", began: T0, later: false, requests: count(2, 5) },
  ].map((s, i) => ({ ...s, ...over[i] }) as StoreProgress);

let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0 + 9_000);
  root = document.createElement("div");
  document.body.append(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  vi.useRealTimers();
  setLanguage("en");
});

const show = (list: StoreProgress[]) => act(() => render(h(ProgressList, { stores: list }), root));
const lines = () => [...root.querySelectorAll("li")].map((li) => li.textContent);

describe("ProgressList", () => {
  it("has one line per chain with step, requests and seconds, and the time left below", async () => {
    setLanguage("de");
    await show(stores());
    expect(lines()).toEqual([
      "Kauflandfertig · 2 von 2 Anfragen · 3 s",
      "PennyAngebote … · 7 von 18 Anfragen · 9 s",
      "GlobusAngebote … · 2 von 5 Anfragen · 9 s",
    ]);
    expect(root.querySelector(".rz-holen-rest")?.textContent).toBe("noch etwa 15 s");
  });

  it("is written in English too", async () => {
    await show(stores());
    expect(lines()[1]).toBe("Pennyoffers … · 7 of 18 requests · 9 s");
    expect(root.querySelector(".rz-holen-rest")?.textContent).toBe("about 15 s left");
  });

  it("shows only the count where the total is not known, and no time left", async () => {
    setLanguage("de");
    await show(stores([{}, { requests: count(7) }]));
    expect(lines()[1]).toBe("PennyAngebote … · 7 Anfragen · 9 s");
    expect(root.querySelector(".rz-holen-rest")).toBeNull();
  });

  it("shows no count before the first request has ended, only the step and the seconds", async () => {
    setLanguage("de");
    await show(stores([{}, { step: "waiting", requests: undefined, later: undefined }]));
    expect(lines()[1]).toBe("Pennywartet · 9 s");
  });

  it("keeps the seconds of a flyer download as before and shows no requests for it", async () => {
    setLanguage("de");
    await show([{ id: "lidl", name: "Lidl", step: "flyer", began: T0, since: T0 + 2_000, requests: count(1) }]);
    expect(lines()).toEqual(["LidlProspekt wird geladen … 7 s"]);
  });

  it("counts the seconds on, once a second, and stops the seconds of a chain that is done", async () => {
    setLanguage("de");
    await show(stores());
    await act(() => void vi.advanceTimersByTime(2_000));
    expect(lines()[0]).toBe("Kauflandfertig · 2 von 2 Anfragen · 3 s");
    expect(lines()[1]).toBe("PennyAngebote … · 7 von 18 Anfragen · 11 s");
  });

  it("has a polite live region that names how many chains are done and does not change with the requests", async () => {
    setLanguage("de");
    await show(stores());
    const status = root.querySelector("[role=status]")!;
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.textContent).toBe("Preise werden geholt … 1 von 3 Ketten fertig");
    await show(stores([{}, { requests: count(11, 18) }]));
    expect(root.querySelector("[role=status]")!.textContent).toBe("Preise werden geholt … 1 von 3 Ketten fertig");
    await show(stores([{}, { step: "done", until: T0 + 9_000 }]));
    expect(root.querySelector("[role=status]")!.textContent).toBe("Preise werden geholt … 2 von 3 Ketten fertig");
    // the lines are not live regions themselves
    expect(root.querySelectorAll("[aria-live]")).toHaveLength(1);
  });

  it("uses tabular numbers for the figures", async () => {
    await show(stores());
    expect(root.querySelectorAll("li .rz-holen-zahlen")).toHaveLength(3);
  });
});
