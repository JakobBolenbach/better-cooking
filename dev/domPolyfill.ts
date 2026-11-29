// Polyfill of Obsidian's createEl and createDiv for the preview and the tests, where a plain DOM has no such methods.
// It covers what Better Cooking uses: class, text, attributes, a callback; the new element is appended to the node.
interface Info {
  cls?: string | string[];
  text?: string;
  attr?: Record<string, string | number | boolean | null>;
}

function fill<E extends HTMLElement>(
  node: Node,
  el: E,
  o: Info | string | undefined,
  cb: ((el: E) => void) | undefined,
): E {
  const info: Info = typeof o === "string" ? { cls: o } : (o ?? {});
  if (info.cls) el.classList.add(...[info.cls].flat().flatMap((c) => c.split(/\s+/).filter(Boolean)));
  if (info.text !== undefined) el.textContent = info.text;
  for (const [k, v] of Object.entries(info.attr ?? {})) if (v !== null) el.setAttribute(k, String(v));
  node.appendChild(el);
  cb?.(el);
  return el;
}

export function installDomPolyfill() {
  const proto = Node.prototype as Partial<Node>;
  proto.createEl ??= function <K extends keyof HTMLElementTagNameMap>(
    this: Node,
    tag: K,
    o?: Info | string,
    cb?: (el: HTMLElementTagNameMap[K]) => void,
  ) {
    return fill(this, (this.ownerDocument ?? (this as Document)).createElement(tag), o, cb);
  };
  proto.createDiv ??= function (this: Node, o?: Info | string, cb?: (el: HTMLDivElement) => void) {
    return this.createEl("div", o, cb);
  };
}
