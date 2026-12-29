import { createHash } from "node:crypto";

export function failureSignature(storyId: string, rules: string[]) {
  return createHash("sha256").update(JSON.stringify([storyId, [...new Set(rules)].sort()])).digest("hex");
}
