// What a map check in the real Obsidian must see (shared by `pnpm e2e:map` and `pnpm e2e:plan`): at least one real tile picture is visible in the map box,
// and no console message says that a picture was blocked by a Content-Security-Policy (the startup snapshot of Obsidian, "img-src app: data:", blocks blob: pictures).

/** Messages of the console that mean a picture or other resource was blocked by a CSP. */
export const isCspViolation = (text) => /Content[- ]Security[- ]Policy/i.test(text);

/**
 * The tile pictures of the map under `scope` that are really shown: loaded, inside the box, and not one flat colour (a real OpenStreetMap tile has
 * many colours; a grey "blocked" or empty picture has few). Runs in the page.
 */
export function visibleTiles(page, scope) {
  return page.evaluate((sel) => {
    const box = document.querySelector(`${sel} .rz-map`);
    if (!box) return { total: 0, real: 0, sources: [] };
    const r = box.getBoundingClientRect();
    const imgs = [...box.querySelectorAll(".rz-map-kacheln img")];
    let real = 0;
    const sources = new Set();
    for (const img of imgs) {
      const b = img.getBoundingClientRect();
      const inside = b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom;
      if (!img.complete || img.naturalWidth === 0 || !inside) continue;
      sources.add(img.src.slice(0, img.src.indexOf(",") + 1));
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0, 32, 32);
      const d = g.getImageData(0, 0, 32, 32).data;
      const colours = new Set();
      for (let i = 0; i < d.length; i += 4) colours.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
      if (colours.size > 8) real++;
    }
    return { total: imgs.length, real, sources: [...sources] };
  }, scope);
}

/**
 * Do the tile pictures of the map load in a document like Obsidian's startup snapshot? Obsidian copies the visible page (with the `src` of every
 * picture) into a static document with the CSP `default-src 'none'; style-src 'unsafe-inline' app:; img-src app: data:; font-src app: data:`
 * (checked in the app code of Obsidian 1.15.1, function `sle`) that it shows at the next start. A `blob:` picture is blocked there.
 */
export function loadInSnapshotCsp(page, scope) {
  return page.evaluate(async (sel) => {
    const srcs = [...document.querySelectorAll(`${sel} .rz-map-kacheln img`)].map((i) => i.getAttribute("src"));
    const csp = "default-src 'none'; style-src 'unsafe-inline' app:; img-src app: data:; font-src app: data:";
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;left:-9999px;width:10px;height:10px";
    frame.srcdoc = `<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="${csp}"></head><body></body></html>`;
    document.body.append(frame);
    await new Promise((r) => (frame.onload = r));
    const doc = frame.contentDocument;
    const results = await Promise.all(
      srcs.map(
        (src) =>
          new Promise((resolve) => {
            const img = doc.createElement("img");
            img.onload = () => resolve(true);
            img.onerror = () => resolve(false);
            img.src = src;
            doc.body.append(img);
          }),
      ),
    );
    frame.remove();
    return { total: srcs.length, loaded: results.filter(Boolean).length };
  }, scope);
}
