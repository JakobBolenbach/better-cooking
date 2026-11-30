// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { useWhatsNew, type WhatsNewHost } from "../src/ui/whatsNew";
import { CHANGELOG_URL, type Release } from "../src/whatsNew";
import { setLanguage } from "../src/i18n";

const R: Release[] = [
  { version: "1.2.0", en: ["Second"], de: ["Zweites"] },
  { version: "1.1.0", en: ["First"], de: ["Erstes"] },
];
const host = (over: Partial<WhatsNewHost> = {}): WhatsNewHost => ({
  version: "1.2.0",
  pending: R,
  all: R,
  request: 0,
  onRequest: () => undefined,
  onSeen: () => undefined,
  ...over,
});
function Harness(p: { host: WhatsNewHost; startOpen?: boolean }) {
  const w = useWhatsNew(p.host, p.startOpen);
  return (
    <div class="rz-app" tabIndex={-1}>
      {w.hint}
      {w.modal}
    </div>
  );
}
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
const mount = (h: WhatsNewHost, startOpen?: boolean) =>
  act(() => render(<Harness host={h} startOpen={startOpen} />, root));

describe("the hint", () => {
  it("names the version, has labelled buttons and calls the right one", async () => {
    const onSeen = vi.fn();
    await mount(host({ onSeen }));
    expect(root.textContent).toContain("Better Cooking 1.2.0: what's new");
    await act(() => root.querySelector<HTMLButtonElement>("button:not([aria-label])")!.click());
    expect(root.querySelector("[role=dialog]")).not.toBeNull();
    expect(onSeen).not.toHaveBeenCalled();
  });
  it("closing it with its button counts as seen and moves the focus to the app", async () => {
    const onSeen = vi.fn();
    await mount(host({ onSeen }));
    const close = root.querySelector<HTMLButtonElement>("button[aria-label='Dismiss hint']")!;
    close.focus();
    await act(() => close.click());
    expect(onSeen).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(root.querySelector(".rz-app"));
  });
  it("is not there without pending releases", async () => {
    await mount(host({ pending: [] }));
    expect(root.querySelector(".rz-neu")).toBeNull();
  });
});

describe("the page", () => {
  it("lists the releases newest first in the interface language, with a changelog link that opens only on click", async () => {
    setLanguage("de");
    await mount(host(), true);
    const text = root.textContent ?? "";
    expect(text.indexOf("Version 1.2.0")).toBeGreaterThan(-1);
    expect(text.indexOf("Version 1.2.0")).toBeLessThan(text.indexOf("Version 1.1.0"));
    expect(text).toContain("Zweites");
    const a = root.querySelector<HTMLAnchorElement>("a")!;
    expect(a.href).toBe(CHANGELOG_URL);
    expect(a.rel).toBe("noopener");
  });
  it("says so when there is nothing to list, and closing it counts as seen", async () => {
    const onSeen = vi.fn();
    await mount(host({ all: [], pending: [], onSeen }), true);
    expect(root.textContent).toContain("There is no news for this version yet");
    await act(() => root.querySelector<HTMLButtonElement>("button[aria-label='Close']")!.click());
    expect(root.querySelector("[role=dialog]")).toBeNull();
    expect(onSeen).toHaveBeenCalledTimes(1);
  });
  it("the command (a growing request) opens it with every release, once per request", async () => {
    await mount(host({ pending: [], request: 0 }));
    expect(root.querySelector("[role=dialog]")).toBeNull();
    await mount(host({ pending: [], request: 1 }));
    expect(root.querySelector("[role=dialog]")).not.toBeNull();
    await act(() => root.querySelector<HTMLButtonElement>("button[aria-label='Close']")!.click());
    await mount(host({ pending: [], request: 1 }));
    expect(root.querySelector("[role=dialog]")).toBeNull();
  });
  it("a request that is there at the first mount is not swallowed, and is reported as taken up", async () => {
    const onRequest = vi.fn();
    await mount(host({ pending: [], request: 2, onRequest }));
    expect(root.querySelector("[role=dialog]")).not.toBeNull();
    expect(onRequest).toHaveBeenCalledWith(2);
  });
});
