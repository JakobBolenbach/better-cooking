// @vitest-environment jsdom
// A disclosure says Less while it is open (#539): label, accessible name and chevron follow the state.
import { describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import { render } from "preact";
import { Disclosure } from "../src/ui/disclosure";

const mount = (el: preact.VNode) => {
  const root = document.createElement("div");
  document.body.append(root);
  void act(() => render(el, root));
  return root;
};
const toggle = async (d: HTMLDetailsElement, open: boolean) => {
  await act(() => {
    d.open = open;
    d.dispatchEvent(new Event("toggle"));
  });
};

describe("Disclosure", () => {
  it("says More closed and Less open, with the accessible name and the chevron", async () => {
    const root = mount(
      <Disclosure class="x" closed="More" open="Less" closedAria="More about Tone" openAria="Less about Tone">
        <p>long text</p>
      </Disclosure>,
    );
    const d = root.querySelector("details")!;
    const s = d.querySelector("summary")!;
    expect([s.textContent, s.getAttribute("aria-label")]).toEqual(["More", "More about Tone"]);
    expect(s.querySelector(".rz-icon.auf")).toBeNull();
    await toggle(d, true);
    expect([s.textContent, s.getAttribute("aria-label")]).toEqual(["Less", "Less about Tone"]);
    expect(s.querySelector(".rz-icon.auf")).not.toBeNull();
    await toggle(d, false);
    expect([s.textContent, s.getAttribute("aria-label")]).toEqual(["More", "More about Tone"]);
  });

  it("uses the visible text as the name when no accessible name is given", async () => {
    const root = mount(
      <Disclosure closed="Show" open="Hide">
        x
      </Disclosure>,
    );
    const d = root.querySelector("details")!;
    await toggle(d, true);
    expect(d.querySelector("summary")!.getAttribute("aria-label")).toBe("Hide");
  });
});
