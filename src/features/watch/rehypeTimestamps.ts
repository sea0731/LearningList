import type { Element, ElementContent, Root, RootContent, Text } from "hast";
import { findTimestamps } from "./timestamps";

/** Links made from timestamps point here, e.g. `#t=83`. */
export const TIMESTAMP_HREF_PREFIX = "#t=";

/** Inside these, text stays as it is. */
const SKIP = new Set(["a", "code", "pre", "script", "style"]);

/** Splits a text node into text and timestamp links. */
function splitText(node: Text): ElementContent[] {
  const found = findTimestamps(node.value);
  if (found.length === 0) return [node];
  const parts: ElementContent[] = [];
  let at = 0;
  for (const t of found) {
    if (t.start > at) parts.push({ type: "text", value: node.value.slice(at, t.start) });
    parts.push({
      type: "element",
      tagName: "a",
      properties: { href: `${TIMESTAMP_HREF_PREFIX}${t.seconds}`, className: ["timestamp"] },
      children: [{ type: "text", value: node.value.slice(t.start, t.end) }],
    });
    at = t.end;
  }
  if (at < node.value.length) parts.push({ type: "text", value: node.value.slice(at) });
  return parts;
}

function walk(parent: Root | Element) {
  const children: (RootContent | ElementContent)[] = [];
  for (const child of parent.children) {
    if (child.type === "text") {
      children.push(...splitText(child));
    } else {
      if (child.type === "element" && !SKIP.has(child.tagName)) walk(child);
      children.push(child);
    }
  }
  parent.children = children as typeof parent.children;
}

/** Rehype plugin: `[mm:ss]` / `[h:mm:ss]` in the preview become links to `#t=<seconds>`. */
export function rehypeTimestamps() {
  return (tree: Root) => walk(tree);
}
