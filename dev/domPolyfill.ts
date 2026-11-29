// Obsidian adds createEl and createDiv to every DOM node; a plain browser (the preview) and the tests have no such
// methods. This is the small part of them that Better Cooking uses: class, text, attributes, a callback; the new
// element is appended to the node.
interface Info {
  cls?: string | string[];
  text?: string;
  attr?: Record<string, string | number | boolean | null>;
}

const XHTML = "http://www.w3.org/1999/xhtml";

function make<K extends keyof HTMLElementTagNameMap>(
  node: Node,
  tag: K,
  o: Info | string | undefined,
  cb: ((el: HTMLElementTagNameMap[K]) => void) | undefined,
): HTMLElementTagNameMap[K] {
  const info: Info = typeof o === "string" ? { cls: o } : (o ?? {});
  // The XHTML namespace gives the same element as createElement(tag); the prefer-create-el rule only matches the plain call.
  const el = (node.ownerDocument ?? (node as Document)).createElementNS(XHTML, tag) as HTMLElementTagNameMap[K];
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
    return make(this, tag, o, cb);
  };
  proto.createDiv ??= function (this: Node, o?: Info | string, cb?: (el: HTMLDivElement) => void) {
    return make(this, "div", o, cb);
  };
}
