import { readFileSync } from "node:fs";

// Defense in depth for obvious commands. The OS sandbox is the security boundary.
const blocked = [
  /\brm(?:\.exe)?\s+(?=[^\r\n;&|]*?-[^\s]*(?:r|R))(?=[^\r\n;&|]*?-[^\s]*f)/iu,
  /\bRemove-Item\b[^\r\n;&|]*-Recurse\b/iu,
  /\b(?:git\s+reset\s+--hard|git\s+clean\s+-[^\s]*[fx]|git\s+push\s+(?:--force(?:-with-lease)?|-f)\b)/iu,
  /\b(?:format(?:\.com)?\s+[a-z]:|diskpart(?:\.exe)?|rmdir\s+\/s|del\s+\/s)\b/iu,
];
try {
  const payload = JSON.parse(readFileSync(0, "utf8"));
  const command = payload?.tool_input?.command ?? payload?.tool_input?.cmd;
  const commands = typeof command === "string" ? [command] : Array.isArray(command) ? command : [];
  if (commands.some(entry => typeof entry === "string" && blocked.some(pattern => pattern.test(entry)))) {
    console.error("HealSpec blocked an obviously destructive shell command.");
    process.exitCode = 2;
  }
} catch {
  console.error("HealSpec pre-tool guard expected a JSON hook payload.");
  process.exitCode = 2;
}
