import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { guardedPath } from "../src/core/path-guard.ts";

const root = fileURLToPath(new URL("../dist/site/", import.meta.url));
const types = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".txt": "text/plain", ".json": "application/json", ".svg": "image/svg+xml",
};
export function serveDashboard(port = 4174) {
  return createServer(async (req, res) => {
    try {
      const raw = (req.url ?? "/").split("?")[0];
      const path = raw === "/" ? "index.html" : decodeURIComponent(raw.slice(1));
      const type = types[extname(path)];
      if (req.method !== "GET" || !type) throw new Error("Unknown resource");
      const body = await readFile(await guardedPath(root, path));
      res.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "X-Content-Type-Options": "nosniff" }).end(body);
    } catch {
      res.writeHead(404).end("Resource not found");
    }
  }).listen(port, "127.0.0.1");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  serveDashboard().once("listening", () => console.log("HealSpec dashboard at http://127.0.0.1:4174"));
}
