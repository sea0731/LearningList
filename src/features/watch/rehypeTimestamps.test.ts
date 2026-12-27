import type { Root } from "hast";
import { describe, expect, it } from "vitest";
import { rehypeTimestamps } from "./rehypeTimestamps";

const text = (value: string) => ({ type: "text" as const, value });
const el = (tagName: string, ...children: Root["children"]) =>
  ({ type: "element", tagName, properties: {}, children }) as Root["children"][number];

function run(tree: Root): Root {
  rehypeTimestamps()(tree);
  return tree;
}

describe("rehypeTimestamps", () => {
  it("turns timestamps into links", () => {
    const tree = run({ type: "root", children: [el("li", text("[01:23] ownership, [1:00:00]."))] });
    expect(tree.children[0]).toMatchObject({
      tagName: "li",
      children: [
        { tagName: "a", properties: { href: "#t=83" }, children: [text("[01:23]")] },
        text(" ownership, "),
        { tagName: "a", properties: { href: "#t=3600" }, children: [text("[1:00:00]")] },
        text("."),
      ],
    });
  });

  it("leaves code, links and invalid times alone", () => {
    const tree: Root = {
      type: "root",
      children: [
        el("pre", el("code", text("[01:23]"))),
        el("p", el("code", text("[01:23]"))),
        el("p", el("a", text("[01:23]"))),
        el("p", text("[1:75] [99:99:99]")),
      ],
    };
    const before = JSON.stringify(tree);
    expect(JSON.stringify(run(tree))).toBe(before);
  });
});
