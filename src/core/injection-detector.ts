import { defaultTreeAdapter, parseFragment } from "parse5";
import type { DefaultTreeAdapterTypes } from "parse5";

import { detectsInjection } from "./injection-patterns.ts";
export { detectsInjection } from "./injection-patterns.ts";

// Parse the page as data so entities and inline tags cannot hide words from the detector.
export function markupText(html: string) {
  const root = parseFragment(html);
  function visit(node: DefaultTreeAdapterTypes.Node): string {
    if (defaultTreeAdapter.isTextNode(node)) return node.value;
    if (defaultTreeAdapter.isElementNode(node) && ["script", "style", "template"].includes(node.tagName)) return "";
    const contents = "childNodes" in node ? node.childNodes.map(visit).join("") : "";
    return defaultTreeAdapter.isElementNode(node) &&
      ["p", "br", "div", "section", "aside", "li", "h1", "h2", "main"].includes(node.tagName)
      ? `\n${contents}\n` : contents;
  }
  return visit(root);
}

export function detectsMarkupInjection(html: string) {
  return detectsInjection(html) || detectsInjection(markupText(html));
}
