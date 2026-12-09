// @vitest-environment jsdom
// The settings tab and the view share one store (#250): a row of the tab changes what the view shows and the other way round,
// and a change that arrives from another device (SettingsSync, SettingsViews.io().changed) is what both show afterwards.
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async () => {
  const fake = await import("./stubs/obsidianFake");
  // The view module is loaded for `instanceof`; what it imports from Obsidian and the fake lacks is an empty class.
  return { ...fake, ItemView: class {}, Modal: class {}, Platform: {}, MarkdownRenderer: class {}, Menu: class {} };
});

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { installDomPolyfill } from "../dev/domPolyfill";
import { Setting, type FakeControl } from "./stubs/obsidianFake";
import { App } from "../src/ui/App";
import { DEFAULTS } from "../src/settings";
import { settingValue } from "../src/settingsSpec";
import { specById } from "../src/settingsSpecs";
import { specRow } from "../src/settingsTabRows";
import type { RowContext } from "../src/settingsRows";
import { SettingsSync } from "../src/settingsSync";
import { SettingsViews } from "../src/settingsViews";
import { host, props, useGuide } from "./setupHarness";
import { fakeStore } from "./settingsStoreFake";

installDomPolyfill();
(HTMLElement.prototype as { setText?: (t: string) => void }).setText = function (this: HTMLElement, t: string) {
  this.textContent = t;
};
const g = useGuide();

const ctxFor = (store = fakeStore()) => {
  const calls = { refresh: 0, redraw: 0 };
  const ctx = {
    app: {},
    plugin: {},
    store,
    refresh: () => calls.refresh++,
    onRefresh: () => undefined,
    redraw: () => calls.redraw++,
  } as unknown as RowContext;
  return { ctx, calls, store };
};
const draw = (ctx: RowContext, id: string) => {
  const s = new Setting(document.createElement("div")) as unknown as Setting & {
    controls: FakeControl[];
  };
  specRow(ctx, specById(id)).render(s as never);
  return s;
};
const shown = async (store: ReturnType<typeof fakeStore>, category: string) => {
  await act(() =>
    render(
      h(
        App,
        props({
          setup: host({ due: false }),
          settings: store,
          settingsStart: category as never,
          start: { page: "settings" },
        }),
      ),
      g.root,
    ),
  );
};

describe("the button Show what's new", () => {
  it("in the tab opens the view on the page of the news", async () => {
    const open = vi.fn();
    const { ctx } = ctxFor();
    (ctx as { plugin: unknown }).plugin = { open };
    const row = draw(ctx, "whatsNew");
    expect(row.controls[0].text).toBe("Show what's new");
    await row.controls[0].fire();
    expect(open).toHaveBeenCalledWith({ whatsNew: true });
  });
});

describe("a row of the tab and the page in the view", () => {
  it("a value changed in the tab is what the view shows", async () => {
    const { ctx, store, calls } = ctxFor();
    const row = draw(ctx, "mode");
    await row.controls[0].fire("dunkel");
    expect(store.settings().mode).toBe("dunkel");
    expect(calls.refresh).toBe(1);
    await shown(store, "look");
    expect((g.root.querySelector("#rz-set-mode") as HTMLSelectElement).value).toBe("dunkel");
  });

  it("a toggle and a text of the tab show in the view too", async () => {
    const { ctx, store } = ctxFor();
    await draw(ctx, "openOnStartup").controls[0].fire(true);
    await draw(ctx, "shoppingList").controls[0].fire(" Lists/Buy.md ");
    await shown(store, "advanced");
    expect((g.root.querySelector("#rz-set-openOnStartup") as HTMLInputElement).checked).toBe(true);
    await act(() => render(null, g.root));
    await shown(store, "shopping");
    expect((g.root.querySelector("#rz-set-shoppingList") as HTMLInputElement).value).toBe("Lists/Buy.md");
  });

  it("a value changed in the view is what the tab draws", async () => {
    const store = fakeStore();
    await shown(store, "look");
    const select = g.root.querySelector("#rz-set-palette") as HTMLSelectElement;
    select.value = "calm";
    await act(async () => {
      select.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
    });
    const row = draw(ctxFor(store).ctx, "palette");
    expect(row.controls[0].value).toBe("calm");
  });

  it("a row of the tab warns about a bad value only when the field is left, and saves nothing", async () => {
    const { ctx, store } = ctxFor();
    const row = draw(ctx, "routine");
    const field = row.controls[0];
    await field.fire("nonsense");
    expect(row.descEl.textContent).toBe("");
    expect(store.saves).toEqual([]);
    field.inputEl.dispatchEvent(new Event("change"));
    await new Promise((r) => setTimeout(r, 0));
    expect(row.descEl.textContent).not.toBe("");
  });
});

describe("a change from another device", () => {
  it("goes through SettingsSync and SettingsViews.io().changed: the tab is drawn again and both show the new values", async () => {
    const plugin = {
      settings: { ...DEFAULTS },
      applyLanguage: vi.fn(),
      improve: { jobsChanged: vi.fn() },
      app: { workspace: { getLeavesOfType: () => [] } },
      loadData: vi.fn(),
      saveData: vi.fn(() => Promise.resolve()),
    };
    const views = new SettingsViews(plugin as never);
    const redrawn = vi.fn();
    views.tab = { redrawAfterExternalChange: redrawn } as never;
    const sync = new SettingsSync(views.io());
    sync.setBase(plugin.settings);
    plugin.loadData.mockResolvedValue({ ...DEFAULTS, palette: "calm", language: "de", stores: "Rewe: Mehl" });
    await sync.onExternal();
    expect(plugin.settings).toMatchObject({ palette: "calm", language: "de", stores: "Rewe: Mehl" });
    expect(plugin.applyLanguage).toHaveBeenCalled();
    expect(redrawn).toHaveBeenCalled();
    // The store reads the live settings of the plugin: the tab's rows and the view's fields both get the new values.
    const store = { ...fakeStore(), settings: () => plugin.settings };
    expect(settingValue(specById("palette"), store)).toBe("calm");
    expect(draw(ctxFor(store).ctx, "palette").controls[0].value).toBe("calm");
    await shown(store, "look");
    expect((g.root.querySelector("#rz-set-palette") as HTMLSelectElement).value).toBe("calm");
  });
});

describe("the picture rows follow the address (ADR 0013, #267)", () => {
  const OPENAI = "https://api.openai.com/v1";
  const GEMINI = "https://generativelanguage.googleapis.com/v1beta/openai";
  const onOpenai = {
    aiProvider: "openai" as const,
    aiEndpoint: OPENAI,
    aiPictures: "on" as const,
    aiPicturesFor: "https://api.openai.com",
  };

  it("an address that changes what the picture rows show draws the tab again when the field is left, not on every key", async () => {
    const { ctx, calls, store } = ctxFor(fakeStore(onOpenai));
    const row = draw(ctx, "aiEndpoint");
    await row.controls[0].fire(GEMINI);
    expect(calls.redraw).toBe(0);
    row.controls[0].inputEl.dispatchEvent(new Event("change"));
    expect(calls.redraw).toBe(1);
    expect(settingValue(specById("aiPictures"), store)).toBe("ask");
  });

  it("an address that leaves the picture rows as they are draws nothing again", async () => {
    const { ctx, calls } = ctxFor(fakeStore({ aiProvider: "openai", aiEndpoint: "https://example.org/v1" }));
    const row = draw(ctx, "aiEndpoint");
    await row.controls[0].fire("https://example.org/v2");
    row.controls[0].inputEl.dispatchEvent(new Event("change"));
    expect(calls.redraw).toBe(0);
  });

  it("an address that takes the pictures away draws the tab again, and the provider list does too", async () => {
    const a = ctxFor(fakeStore(onOpenai));
    const row = draw(a.ctx, "aiEndpoint");
    await row.controls[0].fire("https://api.example.org/v1");
    row.controls[0].inputEl.dispatchEvent(new Event("change"));
    expect(a.calls.redraw).toBe(1);
    const b = ctxFor(fakeStore(onOpenai));
    await draw(b.ctx, "aiProvider").controls[0].fire("anthropic");
    expect(b.calls.redraw).toBe(1);
  });

  it("a picture row changed in the same tab does not redraw it, and the address change afterwards still does (the rows show the old choice otherwise)", async () => {
    const { ctx, calls, store } = ctxFor(fakeStore({ aiProvider: "openai", aiEndpoint: OPENAI }));
    const endpoint = draw(ctx, "aiEndpoint");
    const mode = draw(ctx, "aiPictures");
    const model = draw(ctx, "aiImageModel");
    await mode.controls[0].fire("on");
    await model.controls[0].fire("gpt-image-1");
    model.controls[0].inputEl.dispatchEvent(new Event("change"));
    expect(calls.redraw).toBe(0);
    expect(settingValue(specById("aiPictures"), store)).toBe("on");
    await endpoint.controls[0].fire(GEMINI);
    endpoint.controls[0].inputEl.dispatchEvent(new Event("change"));
    expect(calls.redraw).toBe(1);
    expect(settingValue(specById("aiPictures"), store)).toBe("ask");
    expect(settingValue(specById("aiImageModel"), store)).toBe("");
  });
});
