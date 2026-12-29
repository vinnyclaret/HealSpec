import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { guardedPath } from "../src/core/path-guard.ts";

const root = fileURLToPath(new URL("../dist/site/", import.meta.url));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".txt": "text/plain" };
createServer(async (req, res) => {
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
}).listen(4174, "127.0.0.1", () => console.log("HealSpec dashboard at http://127.0.0.1:4174"));
