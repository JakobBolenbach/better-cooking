// @vitest-environment jsdom
// The cover of a recipe saved from an AI idea (ADR 0013, #267): the own AI's picture started together with the recipe
// text, else an Openverse photo, else the built-in drawing; written once with the note. The requests are mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface Req {
  url: string;
  method?: string;
  body?: string;
}
const sent: Req[] = [];
let handle: (r: Req) => { status: number; json?: unknown; arrayBuffer?: ArrayBuffer } | Promise<never>;
vi.mock("obsidian", () => ({
  requestUrl: async (r: Req) => {
    sent.push(r);
    const a = await handle(r);
    return {
      ...a,
      get json() {
        return a.json;
      },
      arrayBuffer: a.arrayBuffer ?? new ArrayBuffer(0),
    };
  },
}));
const saved: { o: Record<string, unknown> }[] = [];
vi.mock("../src/localImport", () => ({
  loadPage: async () => ({ error: "no" }),
  saveRecipe: async (_a: unknown, _f: string, r: { title: string }, o: Record<string, unknown>) => {
    saved.push({ o });
    return { status: "gespeichert", path: `R/${r.title}.md`, title: r.title, state: "fertig" };
  },
}));

import type { AiSettings } from "../src/ai";
import { saveIdeaWithAi } from "../src/aiImport";
import { setLanguage } from "../src/i18n";
import { FIELD_PRESETS, type NoteFormat } from "../src/noteFormat";
import { dishSvg } from "../src/dishArt";

const EN: NoteFormat = { lang: "en", fields: FIELD_PRESETS.en };
const openai = { provider: "openai" as const, endpoint: "https://api.openai.com/v1", model: "gpt-x" };
const idea = { title: "Tomato soup", description: "Quick.", uses: ["tomato"], missing: [] };
const on = { useAi: true, model: "", photos: true };
const JPEG = new Uint8Array(300).fill(1);
JPEG.set([0xff, 0xd8, 0xff, 0xe0]);
const jpegB64 = btoa(String.fromCharCode(...JPEG));
const recipeAnswer = (extra: Record<string, unknown> = {}) => ({
  status: 200,
  json: {
    choices: [
      {
        message: {
          content: JSON.stringify({
            name: "Tomato soup",
            recipeIngredient: ["4 tomatoes"],
            recipeInstructions: [{ "@type": "HowToStep", text: "Cook." }],
            imageQuery: "tomato soup",
            ...extra,
          }),
        },
      },
    ],
  },
});
const result = {
  results: [
    {
      title: "Tomato soup",
      creator: "Jane",
      license: "by",
      license_version: "2.0",
      url: "https://static.example.org/a.jpg",
      foreign_landing_url: "https://www.flickr.com/photos/x/1",
      thumbnail: "https://api.openverse.org/v1/images/1/thumb/",
      source: "flickr",
      provider: "flickr",
      filetype: "jpg",
      width: 1600,
      height: 1000,
    },
  ],
};
const save = (pictures: typeof on | undefined, ai: AiSettings = openai) =>
  saveIdeaWithAi({} as never, "R", ai, "sk-k", idea, [], EN, pictures);
const bodyOf = (r: Req) => JSON.parse(r.body ?? "{}") as { model: string; prompt: string };
const cover = () => saved[0].o.coverFile as { extension: string; data: ArrayBuffer };

beforeEach(() => {
  setLanguage("en");
  sent.length = 0;
  saved.length = 0;
});

describe("the AI makes the picture", () => {
  beforeEach(() => {
    handle = (r) =>
      r.url.endsWith("/chat/completions")
        ? recipeAnswer()
        : r.url.endsWith("/images/generations")
          ? { status: 200, json: { data: [{ b64_json: jpegB64 }] } }
          : Promise.reject(new Error("unexpected " + r.url));
  });
  it("starts the picture request together with the text request, to the same address with the same key", async () => {
    const order: string[] = [];
    handle = (r) => {
      order.push(r.url.split("/").slice(-2).join("/"));
      return r.url.endsWith("/chat/completions")
        ? recipeAnswer()
        : { status: 200, json: { data: [{ b64_json: jpegB64 }] } };
    };
    await save(on);
    expect(order.sort()).toEqual(["chat/completions", "images/generations"]);
    const image = sent.find((r) => r.url.endsWith("/images/generations"))!;
    expect(image.url).toBe("https://api.openai.com/v1/images/generations");
    expect(bodyOf(image).model).toBe("gpt-image-2");
    expect(bodyOf(image).prompt).toContain("Tomato soup");
  });
  it("hands the picture to saveRecipe as the cover, with a line that the AI made it, and writes once", async () => {
    const r = await save(on);
    expect(saved).toHaveLength(1);
    expect(cover().extension).toBe("jpg");
    expect(saved[0].o.coverCredit).toBe("> Picture made by your AI (gpt-image-2), not a photo of the real dish.");
    expect(saved[0].o.via).toBe("suggested");
    expect(r).toMatchObject({ status: "gespeichert", notice: undefined });
    expect(sent.some((x) => x.url.includes("openverse"))).toBe(false);
  });
  it("uses the model of the setting", async () => {
    await save({ ...on, model: "my-image" });
    expect(bodyOf(sent.find((r) => r.url.endsWith("/images/generations"))!).model).toBe("my-image");
    expect(saved[0].o.coverCredit).toContain("my-image");
  });
  it("does not ask for a picture when the user said no, when the provider cannot, or without settings", async () => {
    await save({ ...on, useAi: false, photos: false });
    await save(on, { provider: "openai", endpoint: "http://localhost:11434/v1", model: "m" });
    await save(undefined);
    expect(sent.filter((r) => r.url.endsWith("/images/generations"))).toHaveLength(0);
  });
});

describe("the AI fails: a photo, then a drawing", () => {
  const failing = (openverse: (r: Req) => ReturnType<typeof handle>) => {
    handle = (r) => {
      if (r.url.endsWith("/chat/completions")) return recipeAnswer();
      if (r.url.endsWith("/images/generations")) return { status: 401, json: { error: { message: "bad key" } } };
      return openverse(r);
    };
  };
  it("takes a photo from Openverse and writes its credit, and tells why the AI made none", async () => {
    failing((r) =>
      r.url.startsWith("https://api.openverse.org/v1/images/?")
        ? { status: 200, json: result }
        : { status: 200, arrayBuffer: JPEG.buffer.slice(0) },
    );
    const r = await save(on);
    expect(new URL(sent.find((x) => x.url.includes("openverse"))!.url).searchParams.get("q")).toBe("tomato soup");
    expect(cover().extension).toBe("jpg");
    expect(saved[0].o.coverCredit).toContain("Photo: “Tomato soup” by Jane, [CC BY 2.0]");
    expect(r).toMatchObject({ notice: expect.stringContaining("No picture from your AI") as string });
  });
  it("falls back to the thumbnail at Openverse when the file cannot be loaded", async () => {
    failing((r) =>
      r.url.startsWith("https://api.openverse.org/v1/images/?")
        ? { status: 200, json: result }
        : r.url.includes("static.example.org")
          ? { status: 404 }
          : { status: 200, arrayBuffer: JPEG.buffer.slice(0) },
    );
    await save(on);
    expect(sent.at(-1)!.url).toBe("https://api.openverse.org/v1/images/1/thumb/");
    expect(saved[0].o.coverCredit).toContain("Photo:");
  });
  it("does not store a download that is no real image (an SVG, HTML)", async () => {
    failing((r) =>
      r.url.startsWith("https://api.openverse.org/v1/images/?")
        ? { status: 200, json: result }
        : {
            status: 200,
            arrayBuffer: new TextEncoder().encode("<svg><script>alert(1)</script></svg>".padEnd(300)).buffer,
          },
    );
    await save(on);
    expect(cover().extension).toBe("svg");
    expect(saved[0].o.coverCredit).toContain("Illustration by Better Cooking");
  });
  it("draws the dish's kind when Openverse has nothing, or cannot be reached, or the setting is off", async () => {
    failing(() => ({ status: 200, json: { results: [] } }));
    await save(on);
    expect(cover().extension).toBe("svg");
    expect(new TextDecoder().decode(cover().data)).toBe(dishSvg("soup"));
    saved.length = 0;
    failing(() => Promise.reject(new Error("offline")));
    await save(on);
    expect(new TextDecoder().decode(cover().data)).toBe(dishSvg("soup"));
    saved.length = 0;
    sent.length = 0;
    await save({ ...on, photos: false });
    expect(sent.some((x) => x.url.includes("openverse"))).toBe(false);
    expect(cover().extension).toBe("svg");
  });
});

describe("the provider cannot make pictures", () => {
  const local = { provider: "anthropic" as const, endpoint: "", model: "m" };
  it("searches Openverse with the recipe's English term, or the idea's when the recipe has none", async () => {
    handle = (r) =>
      r.url.endsWith("/v1/messages")
        ? {
            status: 200,
            json: {
              content: [
                {
                  type: "text",
                  text: recipeAnswer({ imageQuery: "creamy tomato soup" }).json.choices[0].message.content,
                },
              ],
            },
          }
        : r.url.startsWith("https://api.openverse.org/v1/images/?")
          ? { status: 200, json: { results: [] } }
          : { status: 404 };
    await save(on, local);
    expect(sent.some((x) => x.url.includes("images/generations"))).toBe(false);
    expect(new URL(sent.at(-1)!.url).searchParams.get("q")).toBe("creamy tomato soup");
  });
  it("makes no Openverse request for a term that is empty", async () => {
    handle = (r) => (r.url.endsWith("/chat/completions") ? recipeAnswer({ imageQuery: undefined }) : { status: 404 });
    await save(on);
    expect(sent.every((x) => !x.url.includes("openverse"))).toBe(true);
    expect(cover().extension).toBe("svg");
  });
});

describe("failures of the text", () => {
  it("writes nothing when the recipe fails, whatever the picture did", async () => {
    handle = (r) =>
      r.url.endsWith("/chat/completions")
        ? { status: 500, json: null }
        : { status: 200, json: { data: [{ b64_json: jpegB64 }] } };
    expect((await save(on)).status).toBe("fehler");
    expect(saved).toHaveLength(0);
  });
});

describe("a request that never answers", () => {
  afterEach(() => vi.useRealTimers());
  const never = new Promise<never>(() => undefined);
  it("saves the recipe with a photo or the drawing when the picture request hangs, and says why", async () => {
    vi.useFakeTimers();
    handle = (r) => (r.url.endsWith("/chat/completions") ? recipeAnswer() : never);
    const p = save(on);
    for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(30_000);
    const r = await p;
    expect(r).toMatchObject({ status: "gespeichert", notice: expect.stringContaining("too long") as string });
    expect(saved).toHaveLength(1);
    expect(cover().extension).toBe("svg");
  });
  it("saves the recipe with the drawing when Openverse or the download hangs", async () => {
    vi.useFakeTimers();
    handle = (r) =>
      r.url.endsWith("/chat/completions")
        ? recipeAnswer()
        : r.url.endsWith("/images/generations")
          ? { status: 401, json: {} }
          : never;
    const p = save(on);
    for (let i = 0; i < 3; i++) await vi.advanceTimersByTimeAsync(10_000);
    await p;
    expect(saved).toHaveLength(1);
    expect(saved[0].o.coverCredit).toContain("Illustration by Better Cooking");
  });
});
