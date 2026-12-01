// Openverse photos (ADR 0013, #267): the request and the choice of a result; the credit text is in coverCredit.test.ts.
import { describe, expect, it } from "vitest";
import { choosePhoto, openverseRequest } from "../src/openverse";

const hit = (o: Record<string, unknown> = {}) => ({
  id: "1",
  title: "Tomato soup in a bowl",
  creator: "Jane Doe",
  license: "by",
  license_version: "2.0",
  url: "https://live.staticflickr.com/a/1.jpg",
  foreign_landing_url: "https://www.flickr.com/photos/x/1",
  thumbnail: "https://api.openverse.org/v1/images/1/thumb/",
  provider: "flickr",
  source: "flickr",
  filetype: "jpg",
  filesize: 800_000,
  width: 1600,
  height: 1000,
  mature: false,
  tags: [{ name: "soup" }, { name: "tomato" }],
  ...o,
});
const find = (results: unknown[], q = "tomato soup") => choosePhoto({ results }, q);

describe("openverseRequest", () => {
  it("sends one search term, openly licensed photographs only, no mature content, to api.openverse.org", () => {
    const r = openverseRequest("tomato soup");
    const u = new URL(r.url);
    expect(u.origin).toBe("https://api.openverse.org");
    expect(u.pathname).toBe("/v1/images/");
    expect(u.searchParams.get("q")).toBe("tomato soup");
    expect(u.searchParams.get("license")).toBe("cc0,pdm,by,by-sa");
    expect(u.searchParams.get("category")).toBe("photograph");
    expect(u.searchParams.get("mature")).toBe("false");
    expect(r.method).toBe("GET");
    expect([...u.searchParams.keys()].sort()).toEqual(["category", "license", "mature", "page_size", "q"]);
  });
  it("cuts the term down to plain text", () => {
    expect(new URL(openverseRequest("a <b>[x]</b> & `y`").url).searchParams.get("q")).not.toMatch(/[<>[\]`]/);
  });
});

describe("choosePhoto", () => {
  it("takes the first result that fits and keeps what the credit needs", () => {
    expect(find([hit()])).toEqual({
      url: "https://live.staticflickr.com/a/1.jpg",
      thumbnail: "https://api.openverse.org/v1/images/1/thumb/",
      landing: "https://www.flickr.com/photos/x/1",
      title: "Tomato soup in a bowl",
      creator: "Jane Doe",
      license: "by",
      version: "2.0",
    });
  });
  it("skips licences that do not allow reuse (no derivatives, non-commercial) and unknown ones", () => {
    for (const license of ["by-nd", "by-nc", "by-nc-sa", "all-rights-reserved", ""])
      expect(find([hit({ license })])).toBeUndefined();
    for (const license of ["cc0", "pdm", "by-sa"])
      expect(find([hit({ license, license_version: "1.0" })])).toBeDefined();
  });
  it("skips Unsplash and Pexels, mature, small, tall, odd types and addresses that are not public https", () => {
    const bad = [
      hit({ source: "unsplash" }),
      hit({ provider: "pexels" }),
      hit({ foreign_landing_url: "https://unsplash.com/photos/x" }),
      hit({ mature: true }),
      hit({ width: 500, height: 300 }),
      hit({ width: 1000, height: 1600 }),
      hit({ filetype: "svg" }),
      hit({ filetype: "gif" }),
      hit({ url: "http://live.staticflickr.com/a/1.jpg" }),
      hit({ url: "https://192.168.1.5/a.jpg" }),
      hit({ foreign_landing_url: "javascript:alert(1)" }),
      hit({ license_version: "x" }),
    ];
    expect(find(bad)).toBeUndefined();
  });
  it("skips a photo of something else: half of the words of the term must be in the title or tags", () => {
    expect(find([hit({ title: "A cat", tags: [{ name: "pet" }] })])).toBeUndefined();
    expect(find([hit({ title: "A cat", tags: [{ name: "soup" }] })])).toBeDefined();
    expect(find([hit()], "")).toBeUndefined();
  });
  it("takes a later result when the first does not pass, and nothing for a wrong answer", () => {
    expect(find([hit({ license: "by-nc" }), hit({ title: "Second soup" })])?.title).toBe("Second soup");
    for (const json of [null, {}, { results: "x" }, { results: [null, 5, "x"] }])
      expect(choosePhoto(json, "soup")).toBeUndefined();
  });
  it("drops a thumbnail that is not at Openverse, and cuts title and author down to plain text", () => {
    const p = find([
      hit({ thumbnail: "https://evil.example/t.jpg", title: "Soup [x](http://e.example) <b>", creator: "A\nB" }),
    ]);
    expect(p?.thumbnail).toBeUndefined();
    expect(p?.title).not.toMatch(/[[\]<>]/);
    expect(p?.creator).toBe("A B");
  });
});

describe("big originals", () => {
  it("takes the thumbnail at Openverse for a huge or heavy original, and skips one without a thumbnail", () => {
    const thumb = "https://api.openverse.org/v1/images/1/thumb/";
    expect(find([hit({ width: 6000, height: 4000 })])?.url).toBe(thumb);
    expect(find([hit({ filesize: 12_000_000 })])).toMatchObject({ url: thumb, thumbnail: undefined });
    expect(
      find([
        hit({ filesize: 12_000_000, thumbnail: undefined }),
        hit({ id: "2", url: "https://b.example/2.jpg", thumbnail: undefined }),
      ])?.url,
    ).toBe("https://b.example/2.jpg");
    expect(find([hit({ filesize: 900_000 })])?.url).toBe("https://live.staticflickr.com/a/1.jpg");
  });
  it("takes the thumbnail when the file size is missing, even for a width of 3999", () => {
    const thumb = "https://api.openverse.org/v1/images/1/thumb/";
    for (const filesize of [undefined, null, 0, "x"])
      expect(find([hit({ width: 3999, height: 2600, filesize })])).toMatchObject({ url: thumb });
    expect(find([hit({ width: 3999, height: 2600, filesize: undefined, thumbnail: undefined })])).toBeUndefined();
  });
});
