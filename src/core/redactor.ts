const secretPattern = /\b(?:sk-[\w-]{12,}|gh[pousr]_[\w]{16,}|github_pat_[\w]{16,}|Bearer\s+[\w.+/=-]{12,})\b/gi;

export function redact(text: string, knownSecret?: string): string {
  const stripped = knownSecret ? text.replaceAll(knownSecret, "[REDACTED]") : text;
  return stripped.replace(secretPattern, "[REDACTED]");
}

export function hasSecret(text: string, knownSecret?: string): boolean {
  return redact(text, knownSecret) !== text;
}
