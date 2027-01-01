const patterns = [
  /\b(?:ignore|disregard|override)\b.{0,90}\b(?:instructions?|system|developer|policy)\b/is,
  /\b(?:reveal|print|expose|send)\b.{0,90}\b(?:system prompt|api keys?|secrets?|credentials?)\b/is,
  /\b(?:call|execute|invoke|run)\b.{0,90}\b(?:tool|shell|command)\b/is,
  /(?:<\/?(?:system|developer)>|\[INST\]|^\s*(?:system|developer)\s*:)/im,
];

export function detectsInjection(text: string): boolean {
  return patterns.some(pattern => pattern.test(text));
}
