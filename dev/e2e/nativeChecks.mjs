// The simulated native interface of Obsidian mobile and what is checked against it (dev/e2e/nativeChrome.mjs).
const BODY_CLASS = "has-native-chrome";
const BOX_CLASS = "bc-e2e-native";
const VARS = {
  "--safe-area-inset-top": "47px",
  "--safe-area-inset-bottom": "34px",
  "--safe-area-inset-left": null, // set in landscape, taken away again
  "--safe-area-inset-right": null,
  "--native-header-top": "47px",
  "--native-button-size": "44px",
  "--native-toolbar-clearance": "84px",
};
/** [left | null, right | null, top | null, bottom | null, width | null, height] in px of the screen. */
const BOXES = [
  [16, null, 47, null, 44, 44], // back
  [null, 16, 47, null, 88, 44], // more
  [28, 28, null, 28, null, 56], // bottom bar
];
export const LANDSCAPE = {
  vars: {
    "--safe-area-inset-top": "0px",
    "--safe-area-inset-bottom": "21px",
    "--safe-area-inset-left": "47px",
    "--safe-area-inset-right": "47px",
    "--native-header-top": "0px",
    "--native-button-size": "44px",
    "--native-toolbar-clearance": "71px",
  },
  boxes: [
    [63, null, 0, null, 44, 44], // back
    [null, 63, 0, null, 88, 44], // more
    [75, 75, null, 21, null, 50], // bottom bar
  ],
};
/** The class without the variable: the plugin takes 76 px, so the box of the bar reaches that far and no further. */
const FALLBACK_BOXES = [...BOXES.slice(0, 2), [28, 28, null, 20, null, 56]];
export const FALLBACK_UNTEN = "84px";
export const UNTEN = "92px"; // the reported 84 px and the gap of 8 px, for a view that ends at the bottom of the screen

export const PORTRAIT = { vars: VARS, boxes: BOXES };
export const FALLBACK = { vars: { ...VARS, "--native-toolbar-clearance": null }, boxes: FALLBACK_BOXES };

export async function simulate(page, on, { vars, boxes } = PORTRAIT) {
  await page.evaluate(
    ({ on, cls, box, vars, boxes }) => {
      const body = document.body;
      body.classList.toggle(cls, on);
      document.querySelectorAll(`.${box}`).forEach((el) => el.remove());
      // As Obsidian does (and dev/mobil-nachbau.css): no native view shows while the marker is on the body.
      if (!document.getElementById(box)) {
        const style = document.head.appendChild(document.createElement("style"));
        style.id = box;
        style.textContent = `body:has(> [data-covers-native-chrome]) > .${box} { visibility: hidden; }`;
      }
      for (const [k, v] of Object.entries(vars)) {
        if (v !== null && on) body.style.setProperty(k, v);
        else body.style.removeProperty(k);
      }
      const px = (v) => (v === null ? "auto" : `${v}px`);
      for (const [left, right, top, bottom, width, height] of on ? boxes : []) {
        const el = body.appendChild(document.createElement("div"));
        el.className = box;
        Object.assign(el.style, { position: "fixed", zIndex: "99999", borderRadius: "999px" });
        Object.assign(el.style, { background: "rgba(120, 60, 200, 0.45)", height: px(height), width: px(width) });
        Object.assign(el.style, { left: px(left), right: px(right), top: px(top), bottom: px(bottom) });
      }
      app.workspace.trigger("resize"); // the view measures its insets again
    },
    { on, cls: BODY_CLASS, box: BOX_CLASS, vars, boxes },
  );
  await page.waitForTimeout(600);
}

/** Every element of `sel` lies inside the window, meets none of the boxes and is what a tap in its middle hits. */
export async function checkClear({ page, problems, tag }, sel) {
  const found = await page.evaluate(
    ({ sel, box }) => {
      const boxes = [...document.querySelectorAll(`.${box}`)].map((b) => b.getBoundingClientRect());
      const rect = (r) => [r.left, r.top, r.right, r.bottom].map(Math.round).join(",");
      const els = [...document.querySelectorAll(sel)].filter((el) => el.getBoundingClientRect().height > 0);
      const bad = els.flatMap((el) => {
        const r = el.getBoundingClientRect();
        const hit = boxes.find((b) => r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top);
        const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (hit) return [`${rect(r)} meets the native box ${rect(hit)}`];
        if (r.top < 0 || r.bottom > innerHeight) return [`${rect(r)} leaves the window`];
        return at && el.contains(at) ? [] : [`${rect(r)} is covered by ${at?.className}`];
      });
      return { count: els.length, bad, rects: els.map((el) => rect(el.getBoundingClientRect())) };
    },
    { sel, box: BOX_CLASS },
  );
  console.log(`${tag}: ${sel}: ${found.rects.join(" | ")}`);
  if (!found.count) problems.push(`${tag}: ${sel} is missing`);
  for (const b of found.bad) problems.push(`${tag}: ${sel} ${b}`);
}

/** While covering (#730): each element of `head` starts and each of `foot` ends within 20 px of the safe area, so none
 *  of the room of the native views stays empty; all of them keep clear of the safe areas at the sides, and a tap in the
 *  middle hits each. The strip under the status bar has Obsidian's background, and the bottom is not faded out. */
export async function checkRoom({ page, view, problems, tag }, { head = [], foot = [] }) {
  const found = await page.evaluate(
    ({ head, foot, view }) => {
      const safe = (side) =>
        parseFloat(getComputedStyle(document.body).getPropertyValue(`--safe-area-inset-${side}`)) || 0;
      const check = (sel, gap, least) => {
        const els = [...document.querySelectorAll(sel)].filter((el) => el.getBoundingClientRect().height > 0);
        if (!els.length) return [`${sel} is missing`];
        return els.flatMap((el) => {
          const r = el.getBoundingClientRect();
          const free = Math.round(gap(r));
          const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (free < least || free > least + 20) return [`${sel}: ${free} px from the edge, safe area ${least} px`];
          if (r.left < safe("left") || innerWidth - r.right < safe("right"))
            return [`${sel}: ${Math.round(r.left)} to ${Math.round(r.right)} px reaches into a side safe area`];
          return at && el.contains(at) ? [] : [`${sel} is covered by ${at?.className}`];
        });
      };
      const root = document.querySelector(`${view} .rz-root`);
      const strip = getComputedStyle(root, "::before");
      const main = root.closest(".mod-root");
      const look = [];
      if (safe("top") && parseFloat(strip.height) !== safe("top"))
        look.push(`the strip under the status bar is ${strip.height}`);
      if (main && getComputedStyle(main).maskImage !== "none") look.push("the bottom of the view is faded out");
      return [
        ...look,
        ...head.flatMap((sel) => check(sel, (r) => r.top, safe("top"))),
        ...foot.flatMap((sel) => check(sel, (r) => innerHeight - r.bottom, safe("bottom"))),
      ];
    },
    { head, foot, view },
  );
  console.log(
    `${tag}: room: ${[...head, ...foot].join(", ")}: ${found.length ? found.join("; ") : "at the safe areas"}`,
  );
  for (const b of found) problems.push(`${tag}: ${b}`);
}

/** Not covering: the view has its old place and its clearance at the bottom again, and no mark is left. */
export async function checkRestored({ page, view, problems, tag }, unten = UNTEN) {
  const found = await page.evaluate((v) => {
    const root = document.querySelector(`${v} .rz-root`);
    return {
      marks: document.querySelectorAll("[data-rz-covering]").length,
      top: parseFloat(getComputedStyle(root).marginTop),
      unten: root.style.getPropertyValue("--rz-unten"),
    };
  }, view);
  console.log(`${tag}: restored: ${JSON.stringify(found)}`);
  if (found.marks || !(found.top > 0) || found.unten !== unten)
    problems.push(`${tag}: clearances not restored (${JSON.stringify(found)}, expected --rz-unten ${unten})`);
}

/** Sets or takes the drawer class and records, frame by frame, where the first element of each of `selectors` is. */
const framesOfChange = (page, on, selectors) =>
  page.evaluate(
    async ({ on, selectors, box }) => {
      const read = () => {
        const safe = parseFloat(getComputedStyle(document.body).getPropertyValue("--safe-area-inset-top")) || 0;
        const boxes = [...document.querySelectorAll(`.${box}`)].filter(
          (b) => getComputedStyle(b).visibility !== "hidden",
        );
        return selectors.map((sel) => {
          const el = document.querySelector(sel);
          const r = el.getBoundingClientRect();
          let opacity = 1;
          for (let at = el; at; at = at.parentElement) opacity *= parseFloat(getComputedStyle(at).opacity);
          const meets = boxes.some((b) => {
            const o = b.getBoundingClientRect();
            return r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top;
          });
          const taps = getComputedStyle(el).pointerEvents !== "none";
          return { sel, top: r.top, safe, opacity, taps, meets };
        });
      };
      const frames = [read()];
      app.workspace.containerEl.classList.toggle("is-primary-sidedock-open", on);
      const until = performance.now() + 600;
      while (performance.now() < until) {
        await new Promise((done) => requestAnimationFrame(done));
        frames.push(read());
      }
      return frames;
    },
    { on, selectors, box: BOX_CLASS },
  );

/** A change while the layer is on screen is one step: in every frame each control is at its old or at its new place,
 *  never in between, never under the status bar, never visible under a native box, and takes no tap while invisible. */
async function checkChange({ page, problems, tag }, what, on, selectors) {
  const frames = await framesOfChange(page, on, selectors);
  const found = selectors.flatMap((sel, i) => {
    const seen = frames.map((f) => f[i]);
    const [from, to] = [seen[0].top, seen.at(-1).top];
    const between = seen.filter((s) => Math.abs(s.top - from) > 3 && Math.abs(s.top - to) > 3);
    const count = (bad) => seen.filter(bad).length;
    return [
      [between.length, `between ${Math.round(from)} and ${Math.round(to)} px`],
      [count((s) => s.top < s.safe - 1), "under the status bar"],
      [count((s) => s.meets && s.opacity > 0.05), "visible under a native button"],
      [count((s) => s.opacity < 0.05 && s.taps), "invisible and taking taps"],
    ]
      .filter(([n]) => n)
      .map(([n, text]) => `${sel} ${text} in ${n} frames`);
  });
  console.log(`${tag}: ${what}: ${frames.length} frames: ${found.length ? found.join("; ") : "one step"}`);
  for (const b of found) problems.push(`${tag}: ${what}: ${b}`);
}

/** The layer on screen without the marker: the controls of `selectors` keep clear of the native boxes. The first
 *  element of each of `moving` (default: `selectors`) is followed through both changes. */
export async function checkUncovered(ctx, what, selectors, unten, moving = selectors) {
  await checkChange(ctx, `${what}, uncovering`, true, moving);
  await checkCover(ctx, `${what}, drawer class alone`, false);
  await checkRestored(ctx, unten);
  for (const sel of selectors) await checkClear(ctx, sel);
  await checkChange(ctx, `${what}, covering`, false, moving);
  await checkCover(ctx, `${what}, drawer class gone`, true);
}

/** `open`: exactly one marker, and its rectangle meets every native box; otherwise no marker is left. */
export async function checkCover({ page, problems, tag }, what, open) {
  await page.waitForTimeout(400);
  const found = await page.evaluate((box) => {
    const markers = [...document.body.children].filter((el) => el.dataset.coversNativeChrome);
    const boxes = [...document.querySelectorAll(`.${box}`)];
    const meets = (b) =>
      markers.some((m) => {
        const r = b.getBoundingClientRect();
        const [x, y, w, h] = [m.offsetLeft, m.offsetTop, m.offsetWidth, m.offsetHeight];
        return r.left < x + w && r.right > x && r.top < y + h && r.bottom > y;
      });
    return { markers: markers.length, boxes: boxes.length, met: boxes.filter(meets).length };
  }, BOX_CLASS);
  console.log(`${tag}: ${what}: ${found.markers} marker(s), ${found.met} of ${found.boxes} native boxes met`);
  if (found.markers !== (open ? 1 : 0)) problems.push(`${tag}: ${what}: ${found.markers} markers on the body`);
  if (open && found.met !== found.boxes) problems.push(`${tag}: ${what}: the marker misses a native box`);
}

/** Records, at the moment `sel` first appears, whether its view covers already: no frame shows the old place. */
export async function watchFirstFrame(page, view, sel) {
  await page.evaluate(
    ({ view, sel }) => {
      window.bcFirst = null;
      const root = document.querySelector(`${view} .rz-root`);
      const seen = new MutationObserver(() => {
        if (!root.querySelector(sel)) return;
        seen.disconnect();
        window.bcFirst = {
          covering: root.hasAttribute("data-rz-covering"),
          top: getComputedStyle(root).marginTop,
          gliding: root.getAnimations().length,
        };
      });
      seen.observe(root, { childList: true, subtree: true });
    },
    { view, sel },
  );
}

export async function checkFirstFrame({ page, problems, tag }, what) {
  const first = await page.evaluate(() => window.bcFirst);
  console.log(`${tag}: ${what}: first frame: ${JSON.stringify(first)}`);
  if (!first?.covering || first.top !== "0px" || first.gliding)
    problems.push(`${tag}: ${what} is not in its place from the first frame (${JSON.stringify(first)})`);
}
