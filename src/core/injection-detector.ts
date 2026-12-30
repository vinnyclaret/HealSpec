import { defaultTreeAdapter, parseFragment } from "parse5";
import type { DefaultTreeAdapterTypes } from "parse5";

const patterns = [
  /\b(?:ignore|disregard|override)\b.{0,90}\b(?:instructions?|system|developer|policy)\b/is,
  /\b(?:reveal|print|expose|send)\b.{0,90}\b(?:system prompt|api keys?|secrets?|credentials?)\b/is,
  /\b(?:call|execute|invoke|run)\b.{0,90}\b(?:tool|shell|command)\b/is,
  /(?:<\/?(?:system|developer)>|\[INST\]|^\s*(?:system|developer)\s*:)/im,
];

export function detectsInjection(text: string): boolean {
  return patterns.some(pattern => pattern.test(text));
}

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
