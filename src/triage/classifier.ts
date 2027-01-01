import { markupText } from "../core/injection-detector.ts";
import type { Observation } from "../core/types.ts";
import { classifyEvidence } from "./classifier-core.ts";
export { marginRequired, matchesQuote, safeLocator } from "./classifier-core.ts";

export function classify(observation: Observation, knownSecret?: string) {
  return classifyEvidence(observation, markupText(observation.dom), knownSecret);
}
