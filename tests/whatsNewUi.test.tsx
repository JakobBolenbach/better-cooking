// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { WhatsNewBanner, WhatsNewModal } from "../src/ui/whatsNew";
import { CHANGELOG_URL, type Release } from "../src/whatsNew";
import { setLanguage } from "../src/i18n";

const R: Release[] = [
  { version: "1.2.0", en: ["Second"], de: ["Zweites"] },
  { version: "1.1.0", en: ["First"], de: ["Erstes"] },
];
let root: HTMLElement;
beforeEach(() => {
  setLanguage("en");
  root = document.createElement("div");
  document.body.append(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

describe("WhatsNewBanner", () => {
  it("names the version, has labelled buttons and calls the right one", async () => {
    const onShow = vi.fn();
    const onDismiss = vi.fn();
    await act(() => render(<WhatsNewBanner version="1.1.0" onShow={onShow} onDismiss={onDismiss} />, root));
    expect(root.textContent).toContain("Better Cooking 1.1.0: what's new");
    await act(() => root.querySelector<HTMLButtonElement>("button:not([aria-label])")!.click());
    expect(onShow).toHaveBeenCalledTimes(1);
    await act(() => root.querySelector<HTMLButtonElement>("button[aria-label='Dismiss']")!.click());
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("WhatsNewModal", () => {
  it("lists the releases newest first in the interface language, with a changelog link that opens only on click", async () => {
    setLanguage("de");
    await act(() => render(<WhatsNewModal releases={R} onCloseView={() => undefined} />, root));
    const text = root.textContent ?? "";
    expect(text.indexOf("Version 1.2.0")).toBeGreaterThan(-1);
    expect(text.indexOf("Version 1.2.0")).toBeLessThan(text.indexOf("Version 1.1.0"));
    expect(text).toContain("Zweites");
    const a = root.querySelector<HTMLAnchorElement>("a")!;
    expect(a.href).toBe(CHANGELOG_URL);
    expect(a.rel).toBe("noopener");
    expect(root.querySelector("[role=dialog]")).not.toBeNull();
  });
  it("says so when there is nothing to list, and closes with the close buttons", async () => {
    const onCloseView = vi.fn();
    await act(() => render(<WhatsNewModal releases={[]} onCloseView={onCloseView} />, root));
    expect(root.textContent).toContain("There is no news for this version yet");
    await act(() => root.querySelector<HTMLButtonElement>("button[aria-label='Close']")!.click());
    expect(onCloseView).toHaveBeenCalledTimes(1);
  });
});
