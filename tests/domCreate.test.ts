// @vitest-environment jsdom
// The hidden elements are created at their parent (createEl / createDiv of the node), also where there is no Obsidian
// (preview, tests): dev/domPolyfill.ts stands in for it.
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { installDomPolyfill } from "../dev/domPolyfill";
import { applyInsets } from "../src/insets";
import { printPage } from "../src/ui/shareModal";

beforeAll(() => {
  installDomPolyfill();
  Object.assign(window, { activeDocument: document, activeWindow: window });
});
afterEach(() => {
  document.body.replaceChildren();
});

describe("createEl / createDiv at the parent", () => {
  it("the print frame is a hidden iframe at the end of the body", () => {
    printPage("<p>Recipe</p>");
    const frame = document.body.lastElementChild as HTMLIFrameElement;
    expect(frame.tagName).toBe("IFRAME");
    expect(frame.className).toBe("rz-druckrahmen");
    expect(frame.getAttribute("aria-hidden")).toBe("true");
    expect(frame.srcdoc).toBe("<p>Recipe</p>");
  });

  it("the safe-area probe sits next to the view, not inside it", () => {
    const parent = document.body.createDiv();
    const view = parent.createDiv({ cls: "rz-root" });
    applyInsets(view);
    expect(parent.querySelectorAll(".rz-sicher-probe")).toHaveLength(1);
    expect(view.querySelector(".rz-sicher-probe")).toBeNull();
    applyInsets(view);
    expect(parent.querySelectorAll(".rz-sicher-probe")).toHaveLength(1);
  });

  it("builds an element from class list, text and attributes", () => {
    const el = document.body.createEl("p", { cls: ["a", "b"], text: "hi", attr: { title: "t" } });
    expect(el.outerHTML).toBe('<p class="a b" title="t">hi</p>');
  });
});
